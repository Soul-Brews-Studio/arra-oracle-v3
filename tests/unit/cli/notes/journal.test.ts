// #3456: a journal beside the database (a stopped reclaim). The dry run reads what SQLite would recover, reclaim does not
// start, and no export is made that would leave the journal behind.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { runExport } from '@/cli/commands/data-export.ts';
import { addBulk, hotJournal } from './_journal.ts';
import { seedNote, world } from './_kit.ts';

const killed = () => {
  const w = world((s) => { seedNote(s, 'a'); seedNote(s, 'b'); addBulk(s); });
  w.takeBackup();
  hotJournal(w.dbPath);
  return w;
};

test('the dry run reads the recovered database, says why, and leaves every file as it is', async () => {
  const w = killed(), before = w.files();
  const { code, out } = await w.run('empty-space', '--space', 'default');
  expect(code).toBe(0);
  expect(out).toContain('a journal file is beside the database');
  expect(out).toContain('Do not restore a backup for this');
  expect(out).toContain('space "default": 2 note(s)');
  expect(w.files()).toEqual(before);
});

test('reclaim does not start, dry or not, and the journal stays', async () => {
  const w = killed(), before = w.files();
  const dry = await w.run('reclaim');
  expect(dry.out).toContain('a journal file is beside the database');
  const { code, err } = await w.run('reclaim', '--apply');
  expect(code).toBe(1);
  expect(err).toContain('a journal file is beside the database');
  expect(w.files()).toEqual(before);
});

test('data export says what the journal is, and leaves it', () => {
  const w = killed(), before = w.files();
  expect(() => runExport({ outDir: path.join(w.root, 'second'), from: w.dir })).toThrow('a journal file is beside the database');
  expect(w.files()).toEqual(before);
  expect(fs.existsSync(`${w.dbPath}-journal`)).toBe(true);
});
