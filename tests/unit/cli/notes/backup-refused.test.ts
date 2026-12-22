// #3456: --apply changes nothing until the backup is opened and found good.
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { runExport } from '@/cli/commands/data-export.ts';
import { editManifest, learned, notes, reseal, seedNote, world } from './_kit.ts';

const setup = () => { const w = world((s) => { seedNote(s, 'a'); seedNote(s, 'b'); learned(s, 'a'); }); w.takeBackup(); return w; };
type World = ReturnType<typeof setup>;
const copyOf = (w: World) => path.join(w.backup, 'oracle.db');
const editBackup = (w: World, sql: string) => { const db = new Database(copyOf(w)); db.run('PRAGMA foreign_keys = OFF'); db.run(sql); db.close(true); reseal(w.backup); };

/** Overwrites the page of a table the other checks never open, so only quick_check can notice. */
function spoilPage(w: World): void {
  const db = new Database(copyOf(w), { readonly: true });
  const { page } = db.query("SELECT rootpage AS page FROM sqlite_master WHERE name = 'consult_log'").get() as { page: number };
  const { page_size: size } = db.query('PRAGMA page_size').get() as { page_size: number };
  db.close(true);
  const fd = fs.openSync(copyOf(w), 'r+');
  fs.writeSync(fd, Buffer.alloc(size, 7), 0, size, (page - 1) * size);
  fs.closeSync(fd);
  reseal(w.backup);
}

const CASES: Array<[string, (w: World) => string | void, string]> = [
  ['missing', (w) => `${w.backup}.none`, 'backup not found'],
  ['a bare copy of the database', (w) => { const bare = path.join(w.root, 'oracle.db'); fs.copyFileSync(copyOf(w), bare); return bare; }, 'not a data export'],
  ['a copy under another name', (w) => { const bare = path.join(w.backup, 'copy.db'); fs.copyFileSync(copyOf(w), bare); return bare; }, 'not a data export'],
  ['a manifest that is not one', (w) => fs.writeFileSync(path.join(w.backup, 'manifest.json'), 'words'), 'not a data export'],
  ['from another data dir', (w) => editManifest(w.backup, (m) => { m.sourceReal = '/srv/elsewhere/data'; }), 'made from another data dir'],
  ['the live database', (w) => { fs.copyFileSync(path.join(w.backup, 'manifest.json'), path.join(w.dir, 'manifest.json')); return w.dir; }, 'the live database itself'],
  ['a link to the live database', (w) => { fs.renameSync(copyOf(w), `${copyOf(w)}.old`); fs.symlinkSync(w.dbPath, copyOf(w)); }, 'the live database itself'],
  ['two days old, whatever the file date says', (w) => editManifest(w.backup, (m) => { m.createdAt = new Date(Date.now() - 2 * 86_400_000).toISOString(); }), 'more than 24 hours old'],
  ['no date', (w) => editManifest(w.backup, (m) => { m.createdAt = 'soon'; }), 'its date cannot be read'],
  ['a database the manifest does not describe', (w) => fs.appendFileSync(copyOf(w), 'x'), 'not the one its manifest describes'],
  ['not a database', (w) => { fs.writeFileSync(copyOf(w), 'just some words, long enough to be read as a header'.repeat(100)); reseal(w.backup); }, 'cannot be read'],
  ['damaged in a table nothing here reads', spoilPage, 'damaged (quick_check failed)'],
  ['a note short', (w) => editBackup(w, "DELETE FROM oracle_documents WHERE id = 'b'"), 'same number of notes per space'],
  ['same count, another note', (w) => editBackup(w, "UPDATE oracle_documents SET id = 'other' WHERE id = 'a'"), 'does not hold everything'],
];

for (const [name, spoil, message] of CASES) {
  test(`${name}: refused`, async () => {
    const w = setup();
    const file = spoil(w) || w.backup;
    const before = w.use(notes);
    const { code, err } = await w.run('remove', '--space', 'default', 'a', '--apply', '--confirm', 'default', '--backup', file);
    expect(code).toBe(1);
    expect(err).toContain('refused, nothing changed');
    expect(err).toContain(message);
    expect(err).not.toContain('/srv/elsewhere');
    if (message.startsWith('not a data') || message.startsWith('made from')) expect(err).toContain('data export <new dir> --from <data dir>');
    expect(w.audit().map((line) => line.event)).toEqual(['refused']);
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

test('the export itself, or the database file in it, is taken; a data dir reached through a link is the same data dir', async () => {
  const w = setup();
  const link = path.join(w.root, 'link');
  fs.symlinkSync(w.dir, link);
  expect((await w.run('remove', '--space', 'default', 'a', '--apply', '--confirm', 'default', '--backup', copyOf(w))).code).toBe(0);
  fs.rmSync(w.backup, { recursive: true });
  runExport({ outDir: w.backup, from: link });
  expect((await w.run('remove', '--space', 'default', 'b', '--apply', '--confirm', 'default', '--backup', w.backup)).code).toBe(0);
});
