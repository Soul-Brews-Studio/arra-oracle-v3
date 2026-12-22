/**
 * The one way a note leaves the database (#3456): its row and every row other tables keep for it go in ONE transaction.
 *
 * Nothing here leans on ON DELETE CASCADE or on a trigger: a connection has foreign_keys off unless it asks (SQLite's
 * default), and oracle_pointer_index keeps its ids in a JSON list no foreign key can see. Ids are bound as one JSON list, so
 * a run of any size is one pass per table.
 *
 * Kept on purpose: the logs (learn_log without its preview of the text, document_access, supersede_log), which say what
 * happened, and vector_index_manifest, which is how the next vector run finds the vectors to delete.
 */
import type { Database } from 'bun:sqlite';
import { sql } from 'drizzle-orm';
import type { DatabaseConnection } from '../db/index.ts';
import { map3dStale } from '../db/map3d-stale.ts';
import { parseIds } from '../search/pointer-ranking.ts';
import { releaseMarksTo } from './duplicate-marks.ts';

/** Every table with one row (or more) per note, and its note id column. The full-text table and the pointer index are below. */
export const NOTE_TABLES: ReadonlyArray<readonly [table: string, column: string]> = [
  ['oracle_entity_links', 'document_id'],
  ['oracle_text_fingerprint', 'doc_id'],
  ['node_field', 'node_id'],
  ['oracle_thai_entities', 'document_id'],
  ['oracle_document_content', 'id'],
  ['indexing_jobs', 'doc_id'],
];
const POINTER_PAGE = 2000;
const IDS = '(SELECT value FROM json_each(?))';

export const hasTable = (sqlite: Database, name: string) =>
  sqlite.query('SELECT 1 FROM sqlite_master WHERE type = \'table\' AND name = ?').get(name) !== null;

export interface PointerRow { id: string; doc_ids: string }

/** Take the ids out of these lists; a list left empty takes its row with it. A list that holds none of them is not touched. */
export function takeFromPointerRows(sqlite: Database, rows: PointerRow[], gone: ReadonlySet<string>): void {
  const drop = sqlite.query('DELETE FROM oracle_pointer_index WHERE id = ?');
  const keep = sqlite.query('UPDATE oracle_pointer_index SET doc_ids = ?, updated_at = ? WHERE id = ?');
  const now = Date.now();
  for (const row of rows) {
    const ids = parseIds(row.doc_ids);
    const left = ids.filter((id) => !gone.has(id));
    if (left.length === ids.length) continue;
    if (left.length === 0) drop.run(row.id); else keep.run(JSON.stringify(left), now, row.id);
  }
}

/** The same for every list of the space. */
function removeFromPointers(sqlite: Database, tenant: string, gone: ReadonlySet<string>): void {
  const page = sqlite.query('SELECT id, doc_ids FROM oracle_pointer_index WHERE tenant_id = ? AND id > ? ORDER BY id LIMIT ?');
  for (let after = ''; ;) {
    const rows = page.all(tenant, after, POINTER_PAGE) as PointerRow[];
    takeFromPointerRows(sqlite, rows, gone);
    if (rows.length < POINTER_PAGE) return;
    after = rows[rows.length - 1]!.id;
  }
}

/**
 * Remove what other tables hold for these notes; the note rows stay (a soft delete). Call it inside the caller's transaction,
 * while the note rows are still there: the pointer lists are read in the notes' own spaces only. Returns those spaces, for
 * map3dStale once the transaction has committed.
 */
export function removeNoteRows(sqlite: Database, ids: string[]): string[] {
  if (ids.length === 0) return [];
  const list = JSON.stringify(ids);
  const tenants = (sqlite.query(`SELECT DISTINCT tenant_id AS id FROM oracle_documents WHERE id IN ${IDS}`).all(list) as Array<{ id: string }>).map((row) => row.id);
  for (const [table, column] of NOTE_TABLES) {
    if (hasTable(sqlite, table)) sqlite.query(`DELETE FROM ${table} WHERE ${column} IN ${IDS}`).run(list);
  }
  // The log keeps that something was learned, not its words.
  if (hasTable(sqlite, 'learn_log')) sqlite.query(`UPDATE learn_log SET pattern_preview = NULL WHERE pattern_preview IS NOT NULL AND document_id IN ${IDS}`).run(list);
  // By rowid: oracle_fts.id is UNINDEXED (src/search/fts-lookup.ts).
  if (hasTable(sqlite, 'oracle_fts')) sqlite.query(`DELETE FROM oracle_fts WHERE rowid IN (SELECT id FROM oracle_fts_content WHERE c0 IN ${IDS})`).run(list);
  if (!hasTable(sqlite, 'oracle_pointer_index')) return tenants;
  const gone = new Set(ids);
  for (const tenant of tenants) removeFromPointers(sqlite, tenant, gone);
  return tenants;
}

/**
 * Delete these notes with everything kept for them. Copies marked as duplicates of a deleted note go live again.
 * The note rows go through Drizzle, so a delete made in a request is audited as before.
 */
export function removeDocuments({ sqlite, db }: Pick<DatabaseConnection, 'sqlite' | 'db'>, ids: string[]): { released: number } {
  if (ids.length === 0) return { released: 0 };
  const { released, tenants } = sqlite.transaction(() => {
    const spaces = removeNoteRows(sqlite, ids);
    db.run(sql`DELETE FROM oracle_documents WHERE id IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`);
    return { released: releaseMarksTo(sqlite, ids), tenants: spaces };
  }).immediate();
  map3dStale(sqlite, tenants);
  return { released };
}
