/**
 * How many notes still have their source file (#3456). A stored path is relative to the root it was indexed from, and the
 * database records one root: that of the last index run. So a file found there is a fact, and one not found there says nothing.
 */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { hasTable } from '@/indexer/remove-documents.ts';
import type { Log } from './counts.ts';

/** Null when the database records no root that exists here. */
export function notesWithFile(sqlite: Database, ids: string[]): number | null {
  const row = hasTable(sqlite, 'indexing_status') ? sqlite.query('SELECT repo_root AS root FROM indexing_status WHERE id = 1').get() as { root: string | null } | null : null;
  if (!row?.root || !path.isAbsolute(row.root) || !fs.existsSync(row.root)) return null;
  const files = sqlite.query('SELECT source_file AS file, COUNT(*) AS n FROM oracle_documents WHERE id IN (SELECT value FROM json_each(?)) GROUP BY source_file').all(JSON.stringify(ids)) as Array<{ file: string; n: number }>;
  const isFile = (file: string) => { try { return fs.statSync(path.resolve(row.root!, file)).isFile(); } catch { return false; } };
  return files.reduce((sum, { file, n }) => sum + (file && isFile(file) ? n : 0), 0);
}

export function printFilesLeft(sqlite: Database, ids: string[], log: Log): void {
  const found = notesWithFile(sqlite, ids);
  log(found === null
    ? 'source files: cannot be told, this database records no index root that exists here'
    : `source files: at least ${found} of ${ids.length} note(s) still have their file under the root of the last index run; the others cannot be told`);
  log('  this command does not remove files. A note whose file is still in a vault comes back with the next index run;');
  log('  to remove it for good, remove the file or keep it out of the index');
}
