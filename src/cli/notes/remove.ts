/** `notes empty-space` and `notes remove` (#3456): take notes out through removeDocuments, a batch at a time. */
import type { Database } from 'bun:sqlite';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import * as schema from '@/db/schema.ts';
import { canonicalSpaceId } from '@/middleware/space-id.ts';
import { DUP_REASON } from '@/indexer/duplicate-marks.ts';
import { hasTable, removeDocuments, takeFromPointerRows } from '@/indexer/remove-documents.ts';
import { pointerPages } from './counts.ts';
import { linkedTables } from './links.ts';
import { putBack, takeOut, type Taken } from './pointer-lists.ts';
import { noteHashes } from './same-notes.ts';
import { parseIds } from '@/search/pointer-ranking.ts';
import { shortPause, type BatchOptions } from './clean.ts';

/** The ids of a space's notes. The id is taken exactly as typed. Null when the database has no such space. */
export function notesOfSpace(sqlite: Database, space: string): string[] | null {
  if (!sqlite.query('SELECT 1 FROM tenants WHERE id = ?1 UNION SELECT 1 FROM oracle_documents WHERE tenant_id = ?1').get(space)) return null;
  return (sqlite.query('SELECT id FROM oracle_documents WHERE tenant_id = ? ORDER BY rowid').all(space) as Array<{ id: string }>).map((row) => row.id);
}

/** Other spellings of the id that hold notes: an earlier build stored a space in whatever case a request carried. */
export const otherSpellings = (sqlite: Database, space: string) =>
  (sqlite.query('SELECT tenant_id AS space, COUNT(*) AS notes FROM oracle_documents WHERE tenant_id != ? GROUP BY tenant_id ORDER BY tenant_id').all(space) as Array<{ space: string; notes: number }>)
    .filter((row) => canonicalSpaceId(row.space) === canonicalSpaceId(space));

/** Splits a list of ids: notes of exactly this space, notes of another space, ids no note has. */
export function sortIds(sqlite: Database, ids: string[], space: string): { mine: string[]; elsewhere: number; unknown: number } {
  const rows = sqlite.query('SELECT id, tenant_id AS space FROM oracle_documents WHERE id IN (SELECT value FROM json_each(?))').all(JSON.stringify(ids)) as Array<{ id: string; space: string }>;
  const mine = rows.filter((row) => row.space === space).map((row) => row.id);
  return { mine, elsewhere: rows.length - mine.length, unknown: new Set(ids).size - rows.length };
}

/** Notes that stay but point at a removed one: marked copies go live again, a note replaced by hand stays replaced. */
export function successorsLost(sqlite: Database, ids: string[]): { copies: number; replaced: number } {
  const list = JSON.stringify(ids);
  const row = sqlite.query(`SELECT COALESCE(SUM(superseded_reason IS ?1), 0) AS copies, COUNT(*) AS n FROM oracle_documents
    WHERE superseded_by IN (SELECT value FROM json_each(?2)) AND id NOT IN (SELECT value FROM json_each(?2))`).get(DUP_REASON, list) as { copies: number; n: number };
  return { copies: row.copies, replaced: row.n - row.copies };
}

/**
 * True when only tables removeDocuments clears itself point at a note, so nothing is left to ON DELETE CASCADE.
 * Worth it: 1,000 of 50,000 notes with 400,000 links took 0.8 s with foreign_keys off and 14.8 s with it on.
 */
export const clearsEveryLink = (sqlite: Database): boolean => linkedTables(sqlite).length === 0;

export interface RemoveOptions extends BatchOptions {
  /** The hash of each note as the backup holds it (same-notes.ts). A note that no longer matches is left. */
  kept?: Map<string, bigint>;
}

/**
 * Notes of exactly this space. Each batch asks again, inside its own write transaction, what it may delete: a note that moved to
 * another space, or that is no longer what the backup holds, is left. `changed` counts the latter.
 */
export async function removeNotes(sqlite: Database, space: string, ids: string[], { batch = 500, pause = shortPause, kept }: RemoveOptions = {}): Promise<{ changed: number }> {
  sqlite.run(`PRAGMA foreign_keys = ${clearsEveryLink(sqlite) ? 'OFF' : 'ON'}`);
  const db = drizzle(sqlite, { schema });
  const lists = hasTable(sqlite, 'oracle_pointer_index'), batched = ids.length > batch;
  const taken: Taken = new Map();
  // More than one batch: empty the pointer lists first, in short steps. Otherwise every batch would rewrite the same long lists.
  if (lists && batched) {
    const wanted = new Set(ids);
    for (const page of pointerPages(sqlite)) {
      if (!page.some((row) => parseIds(row.doc_ids).some((id) => wanted.has(id)))) continue;
      sqlite.transaction(() => takeOut(sqlite, page.map((row) => row.id), wanted, taken)).immediate();
      await pause();
    }
  }
  const still = sqlite.query('SELECT id FROM oracle_documents WHERE tenant_id = ? AND id IN (SELECT value FROM json_each(?))');
  let changed = 0;
  // Removing a note releases its marked copies, which writes their rows. A chosen copy of a later batch must not count as changed
  // for that: where it matched the backup just before, what it is just after is what the backup stands for.
  const expected = kept && new Map(kept), chosen = JSON.stringify(ids);
  const copiesOf = sqlite.query('SELECT id FROM oracle_documents WHERE superseded_reason = ? AND superseded_by IN (SELECT value FROM json_each(?)) AND id IN (SELECT value FROM json_each(?))');
  const unchanged = (notes: string[]) => { const now = noteHashes(sqlite, notes); return notes.filter((id) => now.get(id) === expected!.get(id)); };
  for (let i = 0; i < ids.length; i += batch) {
    sqlite.transaction(() => {
      let mine = (still.all(space, JSON.stringify(ids.slice(i, i + batch))) as Array<{ id: string }>).map((row) => row.id);
      if (expected) {
        const same = unchanged(mine);
        changed += mine.length - same.length;
        mine = same;
      }
      const copies = expected ? unchanged((copiesOf.all(DUP_REASON, JSON.stringify(mine), chosen) as Array<{ id: string }>).map((row) => row.id).filter((id) => !mine.includes(id))) : [];
      // One batch: the lists of every space lose the ids here; removeDocuments reads only those of the note's own space.
      if (lists && !batched) for (const page of pointerPages(sqlite)) takeFromPointerRows(sqlite, page, new Set(mine));
      removeDocuments({ sqlite, db }, mine);
      if (copies.length > 0) for (const [id, hash] of noteHashes(sqlite, copies)) expected!.set(id, hash);
    }).immediate();
    await pause();
  }
  sqlite.transaction(() => putBack(sqlite, taken)).immediate();
  return { changed };
}
