// The two counts behind /api/health's FTS line, pure so the count worker can run them on its own connection.
import type { Database } from 'bun:sqlite';

export interface FtsCounts { documents: number; indexed: number; counting?: boolean }

export function countFtsRows(db: Database): FtsCounts {
  const count = (table: string) => (db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count: number }).count;
  // the FTS shadow table's rows (c0 index, 0042); COUNT(*) FROM oracle_fts walked every row's text.
  return { documents: count('oracle_documents'), indexed: count('oracle_fts_content') };
}
