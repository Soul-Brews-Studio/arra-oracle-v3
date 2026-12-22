// #3456: the real `notes reclaim --apply`, killed with SIGKILL at three points of its run. The restore command brings back the
// backup whatever was left beside the database.
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { notes, seedNote, world } from './_kit.ts';

const REPO = path.resolve(import.meta.dir, '../../../..');
const size = (file: string) => fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0;

test('killed reclaim, then restore: sound, and the notes of the backup', async () => {
  for (const share of [0, 0.3, 0.7]) {
    const w = world((s) => {
      seedNote(s, 'a'); seedNote(s, 'b');
      s.run('CREATE TABLE plugin_bulk (id INTEGER PRIMARY KEY, body TEXT)');
      s.transaction(() => { for (let i = 0; i < 6000; i++) s.query('INSERT INTO plugin_bulk (body) VALUES (?)').run('made up words '.repeat(300)); })();
      s.run('DELETE FROM plugin_bulk WHERE id % 3 = 0');
    });
    w.takeBackup();
    const full = size(path.join(w.backup, 'oracle.db'));
    w.fresh(); // or reclaim sees this test process as a server and refuses
    const child = Bun.spawn([process.execPath, 'src/cli/index.ts', 'notes', 'reclaim', '--apply', '--data-dir', w.dir], { cwd: REPO, env: { ...process.env, HOME: w.root }, stdout: 'ignore', stderr: 'ignore' });
    while (child.exitCode === null && !(fs.existsSync(`${w.dbPath}-journal`) && size(`${w.dbPath}-journal`) >= full * share)) await Bun.sleep(0);
    child.kill('SIGKILL');
    await child.exited;
    // It was killed in the middle of its run, and past the first point the journal was there to be read.
    expect([share, child.signalCode, share === 0 || size(`${w.dbPath}-journal`) > 0]).toEqual([share, 'SIGKILL', true]);
    // The journal stays as the kill left it; the database gets an inode this process holds no lock on.
    w.fresh();
    const { code, err } = await w.run('restore', '--from', w.backup, '--apply');
    expect([share, code, err]).toEqual([share, 0, '']);
    const db = new Database(w.dbPath);
    expect([share, db.query('PRAGMA quick_check').values(), notes(db), db.query('SELECT COUNT(*) FROM plugin_bulk').values()]).toEqual([share, [['ok']], ['a', 'b'], [[4000]]]);
    db.close();
  }
}, 120_000);
