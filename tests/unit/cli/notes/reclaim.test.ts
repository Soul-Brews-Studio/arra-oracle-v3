// #3456: `notes reclaim` checks the disk and that nobody else has the database open, then gives the free pages back.
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { diskHasRoom, sizes } from '@/cli/notes/reclaim.ts';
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
  const ran = Bun.spawnSync([process.execPath, 'src/cli/index.ts', 'notes', 'reclaim', '--apply', '--data-dir', dir], { cwd: path.resolve(import.meta.dir, '../../../..'), env: { ...process.env, HOME: dir } });
  const audit = fs.readFileSync(path.join(dir, 'arra-exports/notes-audit.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line) as { event: string; result?: string });
  return { code: ran.exitCode, out: ran.stdout.toString(), last: audit.at(-1)! };
};

test('refused while another process has the database open; done when it is closed', () => {
  const dir = untouchedCopy(roomy().dbPath), file = path.join(dir, 'oracle.db');
  const server = new Database(file);
  server.run('PRAGMA journal_mode = WAL');
  server.run("UPDATE oracle_documents SET updated_at = 2 WHERE id = 'a'");
  const refused = cli(dir);
  expect({ code: refused.code, said: refused.out.includes('Stop the server first') }).toEqual({ code: 1, said: true });
  expect(refused.last).toMatchObject({ event: 'finished', result: expect.stringContaining('refused') });
  server.close(true);
  const size = fs.statSync(file).size;
  const done = cli(dir);
  expect({ code: done.code, last: done.last }).toMatchObject({ code: 0, last: { event: 'finished', result: 'done' } });
  expect(fs.statSync(file).size).toBeLessThan(size / 2);
  const after = new Database(file);
  expect([notes(after), after.query('PRAGMA journal_mode').values()]).toEqual([['a'], [['wal']]]);
  after.close();
});

test('no room when the disk has less than the two copies need', () => {
  const w = roomy();
  const sqlite = new Database(w.dbPath);
  const size = sizes(sqlite).database_bytes;
  const room = (free: number) => diskHasRoom({ sqlite, dbPath: w.dbPath, log: () => {}, free: () => free, tmp: w.root });
  expect([room(1000), room(size * 1.5), room(size * 3)]).toEqual([false, false, true]);
  sqlite.close();
});
