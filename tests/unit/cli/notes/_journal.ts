// A really killed writer for the `notes` tests (#3456): a child opens a rollback-journal transaction that has already written
// into the database file, and SIGKILLs itself. What it leaves is a hot `oracle.db-journal`, as a killed VACUUM does.
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

/** Many pages of made-up text in a table of its own, so the killed transaction spills into the database file. */
export function addBulk(sqlite: Database) {
  sqlite.run('CREATE TABLE IF NOT EXISTS plugin_bulk (id INTEGER PRIMARY KEY, body TEXT)');
  sqlite.transaction(() => { for (let i = 0; i < 400; i++) sqlite.query('INSERT INTO plugin_bulk (body) VALUES (?)').run('made up words '.repeat(300)); })();
}

export function hotJournal(dbPath: string): void {
  // On a copy no connection of this test process has ever opened (bun may keep a closed one), then moved into place.
  const file = path.join(tempDir('arra-notes-hot-', path.dirname(path.dirname(dbPath))), 'oracle.db');
  for (const side of ['', '-wal']) if (fs.existsSync(dbPath + side)) fs.copyFileSync(dbPath + side, file + side);
  const script = `const { Database } = require('bun:sqlite'); const db = new Database(${JSON.stringify(file)});
    db.query('PRAGMA journal_mode = DELETE').get(); db.run('PRAGMA cache_size = 10'); db.run('PRAGMA cache_spill = 1'); db.run('BEGIN IMMEDIATE');
    db.run("UPDATE plugin_bulk SET body = upper(body)"); db.run('DELETE FROM plugin_bulk WHERE id % 2 = 0');
    process.kill(process.pid, 'SIGKILL');`;
  const ran = Bun.spawnSync([process.execPath, '-e', script]);
  if (ran.signalCode !== 'SIGKILL' || !fs.existsSync(`${file}-journal`) || fs.statSync(`${file}-journal`).size === 0) {
    throw new Error(`no hot journal was left (${ran.signalCode ?? ran.exitCode}): ${ran.stderr.toString()}`);
  }
  for (const side of ['-wal', '-shm']) fs.rmSync(dbPath + side, { force: true });
  for (const side of ['', '-journal']) fs.renameSync(file + side, dbPath + side);
}
