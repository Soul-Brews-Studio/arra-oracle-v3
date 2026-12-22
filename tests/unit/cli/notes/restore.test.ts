// #3456: `notes restore --from <backup>` is the way back. Dry run first; it counts what was written since; nothing is deleted.
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { addBulk, hotJournal } from './_journal.ts';
import { notes, seedNote, world } from './_kit.ts';

const removed = async () => {
  const w = world((s) => { seedNote(s, 'a'); seedNote(s, 'b'); seedNote(s, 'other', 'blue'); addBulk(s); });
  w.takeBackup();
  const before = w.use(notes);
  expect((await w.run('remove', '--space', 'default', 'a', '--apply', '--confirm', 'default', '--backup', w.backup)).code).toBe(0);
  w.fresh();
  return { ...w, before };
};
const sound = (file: string) => { const db = new Database(file, { readonly: true }); try { return [db.query('PRAGMA quick_check').values(), notes(db)]; } finally { db.close(); } };
const asides = (dir: string) => fs.readdirSync(dir).filter((name) => name.startsWith('before-restore-')).sort();

test('the dry run counts what was written since, per space, and changes nothing', async () => {
  const w = await removed();
  w.use((s) => { seedNote(s, 'newer', 'blue'); s.run("UPDATE oracle_documents SET updated_at = 9 WHERE id = 'b'"); });
  w.fresh();
  const before = w.files();
  const { code, out } = await w.run('restore', '--from', w.backup);
  expect(code).toBe(0);
  expect(out).toContain('EVERY space');
  expect(out).toMatch(/oracle_documents +space blue +1\n/);
  expect(out).toMatch(/oracle_documents +space default +1\n/);
  expect(out).toContain('dry run: nothing changed');
  expect(w.files()).toEqual(before);
});

test('--apply puts the backup in place and keeps every present file; a second run finds it there', async () => {
  const w = await removed();
  w.use((s) => { seedNote(s, 'newer', 'blue'); });
  w.fresh();
  const done = await w.run('restore', '--from', w.backup, '--apply');
  expect({ code: done.code, err: done.err }).toEqual({ code: 0, err: '' });
  expect(done.out).toContain('integrity_check ok');
  expect(sound(w.dbPath)).toEqual([[['ok']], w.before]);
  const [aside] = asides(w.dir);
  expect(sound(path.join(w.dir, aside!, 'oracle.db'))).toEqual([[['ok']], ['b', 'newer', 'other']]);
  const again = await w.run('restore', '--from', w.backup, '--apply');
  expect({ code: again.code, said: again.out.includes('already in place') }).toEqual({ code: 0, said: true });
  expect(asides(w.dir)).toEqual([aside!]);
  expect(w.audit().slice(-3).map((line) => [line.event, line.command, line.result])).toEqual([['started', 'restore', undefined], ['finished', 'restore', 'done'], ['finished', 'restore', 'already in place']]);
});

test('with a hot journal beside the database: the journal is moved with it, and the restored file is sound', async () => {
  const w = await removed();
  hotJournal(w.dbPath);
  const { code, out } = await w.run('restore', '--from', w.backup, '--apply');
  expect(code).toBe(0);
  expect(out).toContain('oracle.db-journal');
  expect(fs.existsSync(`${w.dbPath}-journal`)).toBe(false);
  expect(sound(w.dbPath)).toEqual([[['ok']], w.before]);
  const aside = path.join(w.dir, asides(w.dir)[0]!);
  expect(fs.statSync(path.join(aside, 'oracle.db-journal')).size).toBeGreaterThan(0);
});

test('a database that cannot be read is said so, never counted as nothing, and can still be restored', async () => {
  const w = await removed();
  for (const side of ['-wal', '-shm']) fs.rmSync(`${w.dbPath}${side}`, { force: true });
  fs.writeFileSync(w.dbPath, 'not a database at all '.repeat(500));
  const dry = await w.run('restore', '--from', w.backup);
  expect(dry.code).toBe(0);
  expect(dry.out).toContain('cannot be counted');
  expect((await w.run('restore', '--from', w.backup, '--apply')).code).toBe(0);
  expect(sound(w.dbPath)).toEqual([[['ok']], w.before]);
});

test('refused, nothing moved: no export, another data dir, a damaged copy, or a server with the database open', async () => {
  const w = await removed();
  const copy = path.join(w.backup, 'oracle.db'), before = w.files();
  expect((await w.run('restore', '--from', path.join(w.root, 'none'), '--apply')).err).toContain('backup not found');
  const server = Bun.spawn([process.execPath, '-e', `const { Database } = require('bun:sqlite'); const db = new Database(${JSON.stringify(w.dbPath)});
    db.query('PRAGMA journal_mode = WAL').get(); db.query('SELECT COUNT(*) FROM oracle_documents').get(); console.log('ready'); setInterval(() => {}, 1000);`], { stdout: 'pipe' });
  await server.stdout.getReader().read();
  const open = w.files();
  const busy = await w.run('restore', '--from', w.backup, '--apply');
  expect({ code: busy.code, said: busy.err.includes('Stop the server first') }).toEqual({ code: 1, said: true });
  expect([w.files(), asides(w.dir)]).toEqual([open, []]);
  server.kill('SIGKILL');
  await server.exited;
  fs.appendFileSync(copy, 'x');
  expect((await w.run('restore', '--from', w.backup, '--apply')).err).toContain('not the one its manifest describes');
  expect(asides(w.dir)).toEqual([]);
  expect(before.length).toBeGreaterThan(0);
});
