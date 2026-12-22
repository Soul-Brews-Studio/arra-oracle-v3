// #3456: a run ended by a signal leaves no copy of the notes, whole batches, and a second audit line; and the undo of the guide.
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { notes, seedMany, world, type AuditLine } from './_kit.ts';

const REPO = path.resolve(import.meta.dir, '../../../..');
const SIGNALS = [['SIGHUP', 129], ['SIGINT', 130], ['SIGTERM', 143]] as const;

function start(w: ReturnType<typeof world>, ...args: string[]) {
  const tmp = path.join(w.root, 'tmp'), home = path.join(tmp, 'home');
  fs.mkdirSync(home, { recursive: true });
  const child = Bun.spawn([process.execPath, 'src/cli/index.ts', 'notes', ...args, '--data-dir', w.dir], { cwd: REPO, env: { ...process.env, TMPDIR: tmp, HOME: home }, stdout: 'pipe', stderr: 'pipe' });
  const audit = () => { try { return fs.readFileSync(path.join(home, 'arra-exports/notes-audit.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line) as AuditLine); } catch { return []; } };
  return { child, tmp, audit, copies: () => fs.readdirSync(tmp).filter((name) => name.startsWith('arra-notes-')) };
}
const until = async (ok: () => boolean, child: { exitCode: number | null }) => { while (!ok() && child.exitCode === null) await Bun.sleep(0); };

for (const [signal, code] of SIGNALS) {
  test(`${signal} during a dry run: the copy is gone`, async () => {
    const w = world((s) => seedMany(s, 'n', 1500));
    const server = new Database(w.dbPath); // keeps a -wal file, so the dry run makes a copy
    server.run('UPDATE oracle_documents SET updated_at = 5');
    const run = start(w, 'clean');
    await until(() => run.copies().length > 0, run.child);
    expect(run.copies().length).toBe(1);
    run.child.kill(signal);
    await run.child.exited;
    expect(run.copies()).toEqual([]);
    server.close();
  });

  test(`${signal} during --apply: whole batches, no copy, and the audit says so`, async () => {
    const w = world((s) => seedMany(s, 'n', 4000));
    w.takeBackup();
    const run = start(w, 'empty-space', '--space', 'default', '--confirm', 'default', '--apply', '--backup', w.backup);
    await until(() => run.audit().length > 0, run.child);
    run.child.kill(signal);
    expect(await run.child.exited).toBe(code);
    expect(run.copies()).toEqual([]);
    expect(run.audit().map((line) => [line.event, line.result])).toEqual([['started', undefined], ['finished', `stopped by ${signal}`]]);
    const left = w.use((s) => notes(s).length);
    expect(left).toBeGreaterThan(0);
    expect(left % 500).toBe(0);
  });
}

test('a folder an earlier run left is named and not deleted', async () => {
  const w = world((s) => seedMany(s, 'n', 2));
  const old = path.join(w.root, 'tmp', 'arra-notes-dry-old');
  const export_ = path.join(w.root, 'tmp', 'data-vacuum-old');
  for (const dir of [old, export_]) fs.mkdirSync(dir, { recursive: true });
  const run = start(w, 'clean');
  const out = await new Response(run.child.stdout).text();
  expect(out).toContain('2 folder(s) of another notes run or data export');
  expect(out).toContain(old);
  expect(out).toContain(export_);
  expect(fs.existsSync(old)).toBe(true);
});

test('the undo of the guide, after a server that was killed', async () => {
  const w = world((s) => seedMany(s, 'n', 60));
  w.takeBackup();
  const before = w.use(notes);
  const server = Bun.spawn([process.execPath, '-e', `const { Database } = require('bun:sqlite'); const db = new Database(${JSON.stringify(w.dbPath)});
    db.run('PRAGMA wal_autocheckpoint = 0'); db.run("DELETE FROM oracle_documents WHERE id < 'n5'"); console.log('ready'); setInterval(() => {}, 1000);`], { stdout: 'pipe' });
  await server.stdout.getReader().read();
  server.kill('SIGKILL');
  await server.exited;
  expect(fs.statSync(`${w.dbPath}-wal`).size).toBeGreaterThan(0);
  const aside = path.join(w.root, 'aside');
  fs.mkdirSync(aside);
  for (const name of ['oracle.db', 'oracle.db-wal', 'oracle.db-shm']) if (fs.existsSync(path.join(w.dir, name))) fs.renameSync(path.join(w.dir, name), path.join(aside, name));
  fs.copyFileSync(path.join(w.backup, 'oracle.db'), w.dbPath);
  const back = new Database(w.dbPath);
  expect(notes(back)).toEqual(before);
  expect(back.query('PRAGMA quick_check').values()).toEqual([['ok']]);
  back.close();
  const guide = fs.readFileSync(path.join(REPO, 'docs/removing-notes.md'), 'utf8');
  expect(guide).toContain('Move `oracle.db`, `oracle.db-wal` and `oracle.db-shm` aside');
});
