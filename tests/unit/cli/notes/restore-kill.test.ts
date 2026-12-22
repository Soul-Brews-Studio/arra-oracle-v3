// #3456: `notes restore --apply` killed with SIGKILL after each of its steps: run it again and it is done; the files that were
// there before are complete in a before-restore folder.
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { addBulk, hotJournal } from './_journal.ts';
import { notes, seedNote, world } from './_kit.ts';

const REPO = path.resolve(import.meta.dir, '../../../..');

/** Runs the command in a process of its own that kills itself after step number `at`; prints the steps it passed. */
function restore(w: ReturnType<typeof world>, at: number) {
  const script = `import { notesCommand } from '@/cli/commands/notes.ts';
    let n = 0;
    const code = await notesCommand(['restore', '--from', ${JSON.stringify(w.backup)}, '--apply', '--data-dir', ${JSON.stringify(w.dir)}], {
      home: ${JSON.stringify(w.home)}, log: () => {}, fail: (line) => console.error(line),
      step: (name) => { process.stdout.write(name + '\\n'); if (++n === ${at}) process.kill(process.pid, 'SIGKILL'); } });
    process.exit(code);`;
  const ran = Bun.spawnSync([process.execPath, '-e', script], { cwd: REPO });
  return { code: ran.exitCode, signal: ran.signalCode, steps: ran.stdout.toString().split('\n').filter(Boolean), err: ran.stderr.toString() };
}
const state = (file: string) => { const db = new Database(file); try { return [db.query('PRAGMA quick_check').values()[0]![0], notes(db), db.query('SELECT COUNT(*) FROM plugin_bulk').values()[0]![0]]; } finally { db.close(); } };

const world_ = () => {
  const w = world((s) => { seedNote(s, 'a'); seedNote(s, 'b'); addBulk(s); });
  w.takeBackup();
  const later = new Database(w.dbPath);
  later.run("DELETE FROM oracle_documents WHERE id = 'a'");
  later.close(true);
  hotJournal(w.dbPath); // oracle.db and oracle.db-journal, as after a killed reclaim
  return w;
};

test('killed after each step, then run again', () => {
  const whole = restore(world_(), 0);
  expect({ code: whole.code, err: whole.err }).toEqual({ code: 0, err: '' });
  expect(whole.steps.length).toBeGreaterThanOrEqual(6);
  for (let at = 1; at <= whole.steps.length; at++) {
    const w = world_(), name = `killed after ${whole.steps[at - 1]}`;
    expect([name, restore(w, at).signal]).toEqual([name, 'SIGKILL']);
    const again = restore(w, 0);
    expect([name, again.code, again.err]).toEqual([name, 0, '']);
    expect([name, fs.existsSync(`${w.dbPath}-journal`), ...state(w.dbPath)]).toEqual([name, false, 'ok', ['a', 'b'], 400]);
    // The old files, complete: every folder with an oracle.db recovers to the database as it was before the restore.
    const kept = fs.readdirSync(w.dir).filter((dir) => dir.startsWith('before-restore-') && fs.existsSync(path.join(w.dir, dir, 'oracle.db')));
    const old = kept.map((dir) => JSON.stringify(state(path.join(w.dir, dir, 'oracle.db'))));
    expect([name, old.includes(JSON.stringify(['ok', ['b'], 400]))]).toEqual([name, true]);
    expect([name, fs.readdirSync(w.dir).filter((file) => file.includes('.restoring') || file.startsWith('restore-probe'))]).toEqual([name, []]);
  }
}, 120_000);
