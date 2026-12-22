/**
 * `notes clean` (#3456): rows other tables still hold for notes that are gone. A row goes only when its note id has no row in
 * oracle_documents, asked again in the statement that deletes it, so a note written meanwhile keeps its rows.
 */
import type { Database } from 'bun:sqlite';
import { hasTable, NOTE_TABLES, takeFromPointerRows, type PointerRow } from '@/indexer/remove-documents.ts';
import { parseIds } from '@/search/pointer-ranking.ts';
import { goneNotes, NO_PARTS, pointerPages } from './counts.ts';

export interface BatchOptions { batch?: number; pause?: () => Promise<void> }
/** Between two batches the write lock is free, so a running server gets its turn. */
export const shortPause = () => Bun.sleep(20);

export async function cleanGoneNotes(sqlite: Database, { batch = 500, pause = shortPause }: BatchOptions = {}): Promise<void> {
  const gone = goneNotes();
  /** `change` is a statement that ends in "rowid IN (...)" over the picked rows. */
  const sweep = async (source: string, rowid: string, column: string, change: string, extra = '') => {
    const where = `${gone.sql(`${source}.${column}`)}${extra}`;
    const next = sqlite.query(`SELECT ${rowid} AS r FROM ${source} WHERE ${rowid} > ? AND ${where} ORDER BY ${rowid} LIMIT ?`);
    const run = sqlite.query(`${change} IN (SELECT ${rowid} FROM ${source} WHERE ${rowid} IN (SELECT value FROM json_each(?)) AND ${where})`);
    for (let after = -1; ;) {
      const rows = (next.all(after, batch) as Array<{ r: number }>).map((row) => row.r);
      if (rows.length === 0) return;
      run.run(JSON.stringify(rows));
      after = rows[rows.length - 1]!;
      await pause();
    }
  };
  for (const [table, column] of NOTE_TABLES) {
    if (hasTable(sqlite, table)) await sweep(table, 'rowid', column, `DELETE FROM ${table} WHERE rowid`);
  }
  if (hasTable(sqlite, 'oracle_fts')) await sweep('oracle_fts_content', 'id', 'c0', 'DELETE FROM oracle_fts WHERE rowid');
  if (hasTable(sqlite, 'learn_log')) await sweep('learn_log', 'rowid', 'document_id', 'UPDATE learn_log SET pattern_preview = NULL WHERE rowid', ` AND pattern_preview IS NOT NULL${NO_PARTS}`);

  if (!hasTable(sqlite, 'oracle_pointer_index')) return;
  const goneIn = (rows: PointerRow[]) => gone.among(sqlite, [...new Set(rows.flatMap((row) => parseIds(row.doc_ids)))]);
  const again = sqlite.query('SELECT id, doc_ids FROM oracle_pointer_index WHERE id IN (SELECT value FROM json_each(?))');
  for (const page of pointerPages(sqlite)) {
    if (goneIn(page).size === 0) continue;
    // Read again under the write lock: a server may have added a note to one of these lists since.
    sqlite.transaction(() => {
      const rows = again.all(JSON.stringify(page.map((row) => row.id))) as PointerRow[];
      takeFromPointerRows(sqlite, rows, goneIn(rows));
    }).immediate();
    await pause();
  }
}
