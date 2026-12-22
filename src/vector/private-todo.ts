/**
 * The list of notes whose vector may not match the note (#3436): private_vector_todo, by space and id, never with text.
 *
 * Every write of a note's text (ftsContent) and every removal (removeNoteRows) puts its id here, in the caller's own
 * transaction where it has one. That needs no token and opens no store, so an index run without the token can do it. A
 * later call that shows the token starts the job that works the list off (private-catch-up.ts).
 *
 * `rev` is new each time an id is put on the list. The job takes off exactly the `rev` it read, so a note that changed
 * meanwhile stays on it.
 */
import type { Database } from 'bun:sqlite';
import { sql, type SQL } from 'drizzle-orm';
import { SQLiteSyncDialect } from 'drizzle-orm/sqlite-core';
import fs from 'node:fs';
import { canonicalSpaceId } from '@/middleware/space-id.ts';
import { isPrivateSpace, privateSpaces } from '@/middleware/private-spaces.ts';
import { FTS_ORIGINAL_C1 } from '@/search/fts-lookup.ts';
import { errorForLog } from '@/util/log-text.ts';
import type { FtsWriter } from '@/search/fts-write.ts';
import { listedSpaces, privateVectorRoot } from './private-vector-space.ts';

const dialect = new SQLiteSyncDialect();

let saidUnlisted = false;

/**
 * The private spaces that are listed, and any space that has a folder: one switched off for a while catches up later.
 * This runs inside every note write and removal, so it never throws: a root that cannot be listed may hold any private
 * space's folder, and then every private space is followed, so that no removal is lost.
 */
function spacesToFollow(): string[] {
  let kept: string[] = [];
  try { kept = fs.readdirSync(privateVectorRoot(process.env)).map(canonicalSpaceId); } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      kept = [...privateSpaces()];
      if (!saidUnlisted) console.warn(`[PrivateVectors] the folder of the private stores cannot be listed, so every private space is followed: ${errorForLog(error)}`);
      saidUnlisted = true;
    }
  }
  return [...new Set([...listedSpaces(process.env).filter((id) => isPrivateSpace(id)), ...kept])];
}

/** Call it while the note rows are there: the row says which space the note is in. */
export function vectorsDue(db: FtsWriter, ids: string[]): void {
  const spaces = spacesToFollow();
  if (spaces.length === 0 || ids.length === 0) return;
  const query = sql`INSERT INTO private_vector_todo (tenant_id, doc_id, rev)
    SELECT lower(tenant_id), id, lower(hex(randomblob(16))) FROM oracle_documents
    WHERE id IN (SELECT value FROM json_each(${JSON.stringify(ids)})) AND lower(tenant_id) IN (SELECT value FROM json_each(${JSON.stringify(spaces)}))
    ON CONFLICT (tenant_id, doc_id) DO UPDATE SET rev = excluded.rev, tries = 0`;
  try {
    if ('select' in db) (db as { run(q: SQL): unknown }).run(query);
    else { const { sql: text, params } = dialect.sqlToQuery(query); (db as Database).prepare(text).run(...params as string[]); }
  } catch (error) {
    for (let e = error; e instanceof Error; e = e.cause) if (/no such table: private_vector_todo/.test(e.message)) return; // a hand-built database
    throw error;
  }
}

/** `text` null: the note is gone (or deleted softly, or in another space now), so its vector goes. */
export interface Due { id: string; rev: string; tries: number; text: string | null }

/** The next ids to work off. After a failure one at a time, so one note that cannot be embedded does not hold the others. */
export function nextDue(sqlite: Database, space: string, limit: number): Due[] {
  const rows = sqlite.query(`
    SELECT t.doc_id AS id, t.rev, t.tries, CASE WHEN d.id IS NULL THEN NULL ELSE f.text END AS text
    FROM private_vector_todo t
    LEFT JOIN oracle_documents d ON d.id = t.doc_id AND lower(d.tenant_id) = t.tenant_id
    LEFT JOIN (SELECT c0, ${FTS_ORIGINAL_C1} AS text FROM oracle_fts_content) f ON f.c0 = t.doc_id
    WHERE t.tenant_id = ? AND (d.id IS NULL OR f.c0 IS NOT NULL OR d.superseded_at IS NOT NULL) -- a live note without text is being written right now
    GROUP BY t.doc_id ORDER BY t.tries, t.rowid LIMIT ?`).all(space, limit) as Due[];
  const first = rows[0]?.tries ?? 0;
  return first > 0 ? rows.slice(0, 1) : rows.filter((row) => row.tries === 0);
}

export const anyDue = (sqlite: Database, space: string): boolean => sqlite.query('SELECT 1 FROM private_vector_todo WHERE tenant_id = ? LIMIT 1').get(space) !== null;

const REVS = 'tenant_id = ? AND rev IN (SELECT value FROM json_each(?))';
const revs = (due: Due[]) => JSON.stringify(due.map(({ rev }) => rev));

/**
 * The ids that were not put on the list again since `due` was read. An id that is about to be written must also still be a
 * note with text in this space: a run without the settings, before the space has a folder, removes a note and lists nothing.
 */
export function stillDue(sqlite: Database, space: string, due: Due[]): Set<string> {
  const written = JSON.stringify(due.filter(({ text }) => text !== null).map(({ id }) => id));
  return new Set((sqlite.query(`SELECT doc_id AS id FROM private_vector_todo WHERE ${REVS}
    AND (doc_id NOT IN (SELECT value FROM json_each(?)) OR doc_id IN (SELECT d.id FROM oracle_documents d WHERE lower(d.tenant_id) = ?
      AND d.id IN (SELECT c0 FROM oracle_fts_content WHERE c0 IN (SELECT value FROM json_each(?)))))`)
    .all(space, revs(due), written, space, written) as Array<{ id: string }>).map(({ id }) => id));
}
export function takeOff(sqlite: Database, space: string, due: Due[]): void {
  sqlite.query(`DELETE FROM private_vector_todo WHERE ${REVS}`).run(space, revs(due));
}
export function countTry(sqlite: Database, space: string, due: Due[]): void {
  sqlite.query(`UPDATE private_vector_todo SET tries = tries + 1 WHERE ${REVS}`).run(space, revs(due));
}
