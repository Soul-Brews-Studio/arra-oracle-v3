/**
 * `notes reclaim` (#3456): give the space of deleted rows back to the disk with VACUUM. Until then the deleted text is still in
 * the file's free pages. VACUUM writes the database twice and holds it for the whole run, so the server must be stopped; the
 * change of journal mode below fails while any other process has the database open, which is how that is checked.
 */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import type { Log } from './counts.ts';

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;
const freeOn = (dir: string) => { const s = fs.statfsSync(dir); return s.bavail * s.bsize; };
const pragma = (sqlite: Database, name: string) => Object.values(sqlite.query(`PRAGMA ${name}`).get() as Record<string, unknown>)[0];

export interface ReclaimOptions { sqlite: Database; dbPath: string; apply: boolean; log: Log; free?: (dir: string) => number; tmp?: string }

export function reclaim({ sqlite, dbPath, apply, log, free = freeOn, tmp = process.env.SQLITE_TMPDIR || process.env.TMPDIR || '/var/tmp' }: ReclaimOptions): number {
  const pageSize = Number(pragma(sqlite, 'page_size'));
  const size = Number(pragma(sqlite, 'page_count')) * pageSize;
  log(`database ${mb(size)}, of which ${mb(Number(pragma(sqlite, 'freelist_count')) * pageSize)} is free pages`);
  // One copy in SQLite's temp directory, one in the journal next to the database.
  const home = path.dirname(path.resolve(dbPath));
  const sameDisk = fs.statSync(home).dev === fs.statSync(tmp).dev;
  const wants: Array<[string, number]> = sameDisk ? [[home, size * 2]] : [[home, size], [tmp, size]];
  for (const [dir, need] of wants) {
    const has = free(dir);
    log(`free disk at ${dir}: ${mb(has)}, needed ${mb(need)}`);
    if (has < need) { log('refused: not enough free disk'); return 1; }
  }
  log('the server must be stopped for this step');
  if (!apply) { log('dry run: nothing changed. Re-run with --apply after stopping the server.'); return 0; }
  sqlite.run('PRAGMA busy_timeout = 0');
  const before = String(pragma(sqlite, 'journal_mode'));
  try {
    if (String(pragma(sqlite, 'journal_mode = DELETE')) !== 'delete') throw new Error('still open elsewhere');
    sqlite.run('BEGIN EXCLUSIVE'); sqlite.run('COMMIT');
  } catch {
    log('refused: another process has the database open. Stop the server first.');
    return 1;
  }
  try { sqlite.run('VACUUM'); } finally { sqlite.query(`PRAGMA journal_mode = ${before === 'wal' ? 'WAL' : 'DELETE'}`).get(); }
  const sound = pragma(sqlite, 'quick_check');
  log(`now ${mb(Number(pragma(sqlite, 'page_count')) * pageSize)}; quick_check ${sound === 'ok' ? 'ok' : 'FAILED'}`);
  return sound === 'ok' ? 0 : 1;
}
