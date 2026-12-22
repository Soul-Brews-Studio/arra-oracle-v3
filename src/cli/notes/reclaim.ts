/**
 * `notes reclaim` (#3456): give the space of deleted rows back to the disk with VACUUM. Until then the deleted text is still in
 * the file's free pages. VACUUM writes the database twice and holds it for the whole run, so the server must be stopped; the
 * change of journal mode below fails while any other process has the database open, which is how that is checked.
 * A full-text index only marks the words of a deleted row; 'optimize' merges it so they really go, and VACUUM then drops the pages.
 */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import type { Log } from './counts.ts';

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;
const freeOn = (dir: string) => { const s = fs.statfsSync(dir); return s.bavail * s.bsize; };
const pragma = (sqlite: Database, name: string) => Object.values(sqlite.query(`PRAGMA ${name}`).get() as Record<string, unknown>)[0];

export interface Sizes { database_bytes: number; free_pages: number; free_bytes: number }
export function sizes(sqlite: Database): Sizes {
  const page = Number(pragma(sqlite, 'page_size')), free = Number(pragma(sqlite, 'freelist_count'));
  return { database_bytes: Number(pragma(sqlite, 'page_count')) * page, free_pages: free, free_bytes: free * page };
}

export function printFreePages(sqlite: Database, log: Log): void {
  const { database_bytes: all, free_pages: pages, free_bytes: free } = sizes(sqlite);
  log(`database file ${mb(all)}, with ${pages} free page(s), ${mb(free)}; free pages can hold removed text until "notes reclaim"`);
}

export interface DiskCheck { sqlite: Database; dbPath: string; log: Log; free?: (dir: string) => number; tmp?: string }
/** False when VACUUM would not fit: one copy in SQLite's temp directory, one in the journal next to the database. */
export function diskHasRoom({ sqlite, dbPath, log, free = freeOn, tmp = process.env.SQLITE_TMPDIR || process.env.TMPDIR || '/var/tmp' }: DiskCheck): boolean {
  const size = sizes(sqlite).database_bytes, home = path.dirname(path.resolve(dbPath));
  const sameDisk = fs.statSync(home).dev === fs.statSync(tmp).dev;
  const wants: Array<[string, number]> = sameDisk ? [[home, size * 2]] : [[home, size], [tmp, size]];
  return wants.map(([dir, need]) => {
    const has = free(dir);
    log(`free disk at ${dir}: ${mb(has)}, needed ${mb(need)}`);
    return has >= need;
  }).every(Boolean);
}

const fullTextTables = (sqlite: Database) =>
  (sqlite.query("SELECT name FROM sqlite_master WHERE type = 'table' AND sql LIKE 'create virtual table%using%fts5%' ORDER BY name").all() as Array<{ name: string }>).map((row) => `"${row.name.replaceAll('"', '""')}"`);

/** 'done', or why not. */
export function vacuum(sqlite: Database): string {
  sqlite.run('PRAGMA busy_timeout = 0');
  const before = String(pragma(sqlite, 'journal_mode'));
  try {
    if (String(pragma(sqlite, 'journal_mode = DELETE')) !== 'delete') throw new Error('still open elsewhere');
    sqlite.run('BEGIN EXCLUSIVE'); sqlite.run('COMMIT');
  } catch { return 'refused: another process has the database open. Stop the server first.'; }
  try {
    for (const table of fullTextTables(sqlite)) sqlite.run(`INSERT INTO ${table}(${table}) VALUES('optimize')`);
    sqlite.run('VACUUM');
  } finally { sqlite.query(`PRAGMA journal_mode = ${before === 'wal' ? 'WAL' : 'DELETE'}`).get(); }
  return pragma(sqlite, 'quick_check') === 'ok' ? 'done' : 'failed: quick_check';
}
