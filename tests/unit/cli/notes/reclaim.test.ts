// #3456: `notes reclaim` checks the disk and that nobody else has the database open, then gives the free pages back.
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { reclaim } from '@/cli/notes/reclaim.ts';
import { notes, seedNote, world } from './_kit.ts';

const roomy = () => world((s) => {
  seedNote(s, 'a');
  s.transaction(() => { for (let i = 0; i < 300; i++) s.query('INSERT INTO oracle_document_content (id, content) VALUES (?, ?)').run(`x${i}`, 'made up words '.repeat(300)); })();
  s.run("DELETE FROM oracle_document_content WHERE id != 'a'");
});

/** A copy no connection of this test process has ever opened: bun may keep a closed one until its statements are collected. */
function untouchedCopy(dbPath: string): string {
  const dir = tempDir('arra-notes-reclaim-');
  for (const side of ['', '-wal']) if (fs.existsSync(dbPath + side)) fs.copyFileSync(dbPath + side, path.join(dir, `oracle.db${side}`));
  return dir;
}
const cli = (dir: string) => {
  const ran = Bun.spawnSync([process.execPath, 'src/cli/index.ts', 'notes', 'reclaim', '--apply', '--data-dir', dir], { cwd: path.resolve(import.meta.dir, '../../../..') });
  return { code: ran.exitCode, out: ran.stdout.toString() };
};

test('refused while another process has the database open; done when it is closed', () => {
  const dir = untouchedCopy(roomy().dbPath), file = path.join(dir, 'oracle.db');
  const server = new Database(file);
  server.run('PRAGMA journal_mode = WAL');
  server.run("UPDATE oracle_documents SET updated_at = 2 WHERE id = 'a'");
  const refused = cli(dir);
  expect({ code: refused.code, said: refused.out.includes('Stop the server first') }).toEqual({ code: 1, said: true });
  server.close(true);
  const size = fs.statSync(file).size;
  const done = cli(dir);
  expect({ code: done.code, sound: done.out.includes('quick_check ok') }).toEqual({ code: 0, sound: true });
  expect(fs.statSync(file).size).toBeLessThan(size / 2);
  const after = new Database(file);
  expect([notes(after), after.query('PRAGMA journal_mode').values()]).toEqual([['a'], [['wal']]]);
  after.close();
});

test('refused when the disk has too little room', () => {
  const w = roomy();
  const lines: string[] = [];
  const sqlite = new Database(w.dbPath);
  const size = fs.statSync(w.dbPath).size;
  expect(reclaim({ sqlite, dbPath: w.dbPath, apply: true, log: (line) => lines.push(line), free: () => 1000 })).toBe(1);
  sqlite.close();
  expect(lines.at(-1)).toBe('refused: not enough free disk');
  expect(fs.statSync(w.dbPath).size).toBe(size);
});
