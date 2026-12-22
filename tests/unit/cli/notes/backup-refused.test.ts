// #3456: --apply changes nothing until the backup is opened and found good.
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import { learned, notes, seedNote, world } from './_kit.ts';

const setup = () => { const w = world((s) => { seedNote(s, 'a'); seedNote(s, 'b'); learned(s, 'a'); }); w.takeBackup(); return w; };
type World = ReturnType<typeof setup>;
const editBackup = (w: World, sql: string) => { const db = new Database(w.backup); db.run('PRAGMA foreign_keys = OFF'); db.run(sql); db.close(); };

const CASES: Array<[string, (w: World) => string | void, string]> = [
  ['missing', (w) => `${w.backup}.none`, 'backup not found'],
  ['the live database', (w) => w.dbPath, 'the live database itself'],
  ['a link to the live database', (w) => { fs.symlinkSync(w.dbPath, `${w.backup}.link`); return `${w.backup}.link`; }, 'the live database itself'],
  ['two days old', (w) => { const t = Date.now() / 1000 - 2 * 86400; fs.utimesSync(w.backup, t, t); }, 'more than 24 hours old'],
  ['not a database', (w) => fs.writeFileSync(w.backup, 'just some words, long enough to be read as a header'.repeat(100)), 'cannot be read'],
  ['damaged', (w) => { const fd = fs.openSync(w.backup, 'r+'); const size = fs.statSync(w.backup).size; fs.writeSync(fd, Buffer.alloc(size - 8192, 7), 0, size - 8192, 8192); fs.closeSync(fd); }, 'the backup'],
  ['a note short', (w) => editBackup(w, "DELETE FROM oracle_documents WHERE id = 'b'"), 'same number of notes per space'],
  ['same count, another note', (w) => editBackup(w, "UPDATE oracle_documents SET id = 'other' WHERE id = 'a'"), 'does not hold everything'],
];

for (const [name, spoil, message] of CASES) {
  test(`${name}: refused`, async () => {
    const w = setup();
    const file = spoil(w) || w.backup;
    const before = w.use(notes);
    const { code, err } = await w.run('remove', '--space', 'default', 'a', '--apply', '--backup', file);
    expect(code).toBe(1);
    expect(err).toContain('refused, nothing changed');
    expect(err).toContain(message);
    expect(w.use(notes)).toEqual(before);
  });
}

test('--apply without --backup is refused for every command that deletes', async () => {
  const w = setup();
  for (const args of [['clean'], ['empty-space', '--space', 'default'], ['remove', '--space', 'default', 'a'], ['strip-snippets']]) {
    expect((await w.run(...args, '--apply')).err).toContain('--apply needs --backup');
  }
  expect(w.use(notes)).toEqual(['a', 'b']);
});
