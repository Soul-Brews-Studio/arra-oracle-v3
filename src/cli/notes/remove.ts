/** `notes empty-space` and `notes remove` (#3456): take notes out through removeDocuments, a batch at a time. */
import type { Database } from 'bun:sqlite';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import * as schema from '@/db/schema.ts';
import { canonicalSpaceId } from '@/middleware/space-id.ts';
import { DUP_REASON } from '@/indexer/duplicate-marks.ts';
import { NOTE_TABLES, removeDocuments, takeFromPointerRows, type PointerRow } from '@/indexer/remove-documents.ts';
import { pointerPages } from './counts.ts';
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

/** True when only tables removeDocuments clears itself point at a note, so nothing is left to ON DELETE CASCADE. */
function clearsEveryLink(sqlite: Database): boolean {
  const known = new Set(NOTE_TABLES.map(([table]) => table));
  const tables = sqlite.query("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>;
  return tables.every(({ name }) => known.has(name)
    || !(sqlite.query('SELECT "table" AS t FROM pragma_foreign_key_list(?)').all(name) as Array<{ t: string }>).some((link) => link.t === 'oracle_documents'));
}

export async function removeNotes(sqlite: Database, ids: string[], { batch = 500, pause = shortPause }: BatchOptions = {}): Promise<void> {
  // With foreign_keys on, SQLite scans the link table once per deleted note; removeDocuments does not need it.
  sqlite.run(`PRAGMA foreign_keys = ${clearsEveryLink(sqlite) ? 'OFF' : 'ON'}`);
  const db = drizzle(sqlite, { schema });
  // More than one batch: empty the pointer lists first, in short steps. Otherwise every batch would rewrite the same long lists.
  if (ids.length > batch) {
    const gone = new Set(ids);
    const again = sqlite.query('SELECT id, doc_ids FROM oracle_pointer_index WHERE id IN (SELECT value FROM json_each(?))');
    for (const page of pointerPages(sqlite)) {
      sqlite.transaction(() => takeFromPointerRows(sqlite, again.all(JSON.stringify(page.map((row) => row.id))) as PointerRow[], gone)).immediate();
      await pause();
    }
  }
  for (let i = 0; i < ids.length; i += batch) {
    removeDocuments({ sqlite, db }, ids.slice(i, i + batch));
    await pause();
  }
}
