// #3456: every --apply leaves lines in the audit file: refused, or started before the first change and finished after it.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { auditFile, localIso } from '@/cli/notes/audit.ts';
import { learned, notes, rawDelete, seedNote, world } from './_kit.ts';

const small = () => world((s) => {
  seedNote(s, 'note-a', 'blue'); seedNote(s, 'note-b'); seedNote(s, 'note-gone'); learned(s, 'note-a', 'blue');
  s.run("INSERT INTO search_log (query, created_at, results) VALUES ('q', 1, '[{\"id\":\"note-b\",\"snippet\":\"secret words\"}]')");
  rawDelete(s, 'note-gone');
});

test('each command: who, when, what, counts before and after, backup, result; no id and no text', async () => {
  const w = small();
  for (const args of [['clean'], ['strip-snippets'], ['empty-space', '--space', 'blue'], ['remove', '--space', 'default', 'note-b']]) expect((await w.apply(...args)).code).toBe(0);
  const lines = w.audit();
  expect(lines.map((line) => `${line.event} ${line.command} ${line.space}`)).toEqual(['started clean null', 'finished clean null', 'started strip-snippets null', 'finished strip-snippets null',
    'started empty-space blue', 'finished empty-space blue', 'started remove default', 'finished remove default']);
  for (const line of lines) {
    expect(line).toMatchObject({ user: os.userInfo().username, backup: w.backup, data_dir: w.dir });
    expect(line.at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d$/);
    expect(line.before!.length).toBeGreaterThan(0);
    if (line.event === 'finished') expect([line.after, line.result]).toEqual([[], 'done']);
  }
  expect(lines[5]!.before).toContainEqual({ table: 'oracle_documents', space: 'blue', rows: 1 });
  expect(lines[4]!.run).toBe(lines[5]!.run);
  const text = fs.readFileSync(w.auditPath, 'utf8');
  for (const word of ['note-a', 'note-b', 'note-gone', 'secret', 'Boat']) expect(text).not.toContain(word);
  expect([fs.statSync(w.auditPath).mode & 0o777, fs.statSync(path.dirname(w.auditPath)).mode & 0o777]).toEqual([0o600, 0o700]);
});

test('a refused --apply is written too, without what was mistyped; a dry run writes no line', async () => {
  const w = small();
  await w.run('remove', '--space', 'default', 'note-b', '--apply');
  await w.run('remove', '--space', 'default', '--aply', 'note-b', '--apply');
  await w.apply('empty-space', '--space', 'green');
  await w.run('clean');
  expect(w.audit().map((line) => [line.event, line.command, line.result])).toEqual([
    ['refused', 'remove', 'the arguments are not complete or not known'], ['refused', 'remove', 'the arguments are not complete or not known'], ['refused', 'empty-space', 'no space "green" in this database']]);
  expect(fs.readFileSync(w.auditPath, 'utf8')).not.toContain('note-b');
});

test('no audit line, no change', async () => {
  const w = small();
  fs.writeFileSync(path.join(w.home, 'arra-exports'), 'a file where the folder should be');
  const before = w.use(notes);
  for (const args of [['clean'], ['empty-space', '--space', 'blue'], ['reclaim']]) {
    const { code, err } = args[0] === 'reclaim' ? await w.run('reclaim', '--apply') : await w.apply(...args);
    expect({ code, said: err.includes('the audit file cannot be written') }).toEqual({ code: 1, said: true });
  }
  expect(w.use(notes)).toEqual(before);
  expect((await w.run('clean')).out).toContain('oracle_entity_links'); // still there to clean
});

test('a test can write below the temp directory only; an existing file is made private', async () => {
  // Not os.homedir(): a gate may run the tests with a HOME below its temp directory.
  for (const home of [path.dirname(os.tmpdir()), '/', `${os.tmpdir()}-other`]) expect(() => auditFile(home)).toThrow('below the temp directory only');
  const w = small();
  fs.mkdirSync(path.dirname(w.auditPath));
  fs.writeFileSync(w.auditPath, '{"event":"older"}\n', { mode: 0o644 });
  await w.apply('clean');
  expect(w.audit().map((line) => line.event)).toEqual(['older', 'started', 'finished']);
  expect(fs.statSync(w.auditPath).mode & 0o777).toBe(0o600);
  expect(localIso(new Date(0))).toMatch(/^19(70|69)-/);
});

test('an --apply that ends in an unexpected error is written too: the kind of the error, no message of the database', async () => {
  const w = small();
  w.takeBackup();
  fs.writeFileSync(w.dbPath, 'this is not a database, it is a secret text '.repeat(200));
  for (const side of ['-wal', '-shm']) fs.rmSync(`${w.dbPath}${side}`, { force: true });
  const { code, err } = await w.run('clean', '--apply', '--backup', w.backup);
  expect(code).toBe(1);
  expect(err).toContain('refused, nothing changed: unexpected error (SQLITE_NOTADB)');
  expect(w.audit().map((line) => [line.event, line.command, line.result])).toEqual([['refused', 'clean', 'unexpected error (SQLITE_NOTADB)']]);
  expect((await w.run('clean')).code).toBe(1); // a dry run fails the same way and writes no line
  expect(w.audit().length).toBe(1);
});
