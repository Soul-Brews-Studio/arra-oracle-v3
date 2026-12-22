// #3456: the kept 3D map of a space goes when it names a note that is gone or removed; other maps, backups and exports stay.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { keepMap, rawDelete, seedNote, world } from './_kit.ts';

const setup = () => {
  const w = world((s) => { seedNote(s, 'a'); seedNote(s, 'z', 'blue'); seedNote(s, 'gone'); rawDelete(s, 'gone'); });
  return { w, mine: keepMap(w.dir, 'default', ['a', 'gone', 'gone-2']), blue: keepMap(w.dir, 'blue', ['z']), all: keepMap(w.dir, 'all', ['a', 'z', 'gone']) };
};
const there = (...files: string[]) => files.map((file) => fs.existsSync(file));

test('clean: counted per space, removed on --apply, no title printed', async () => {
  const { w, mine, blue, all } = setup();
  const dry = (await w.run('clean')).out;
  expect(dry).toMatch(/map cache entries \(file removed\) +space all +1\n/);
  expect(dry).toMatch(/map cache entries \(file removed\) +space default +2\n/);
  expect(dry).not.toContain('title of');
  expect(there(mine, blue, all)).toEqual([true, true, true]);
  expect((await w.apply('clean')).code).toBe(0);
  expect(there(mine, blue, all)).toEqual([false, true, false]);
});

test('empty-space and remove take the maps that name their notes', async () => {
  const { w, mine, blue } = setup();
  expect((await w.apply('empty-space', '--space', 'blue')).code).toBe(0);
  expect(there(mine, blue)).toEqual([true, false]);
  const again = keepMap(w.dir, 'default', ['a']);
  expect((await w.apply('remove', '--space', 'default', 'a')).out).toContain('map cache entries');
  expect(there(again)).toEqual([false]);
});

test('a file that cannot be read goes with clean; another database\'s map, backups and exports are never touched', async () => {
  const { w, mine } = setup();
  fs.writeFileSync(`${mine}.tmp`, '{"documents":[{"id":"go');
  const others = ['.cache/map3d.other.db.default.json', 'oracle.db.backup-1', 'oracle.db.export-1.json', 'oracle.db.export-1.csv'].map((name) => path.join(w.dir, name));
  for (const file of others) fs.writeFileSync(file, '{"documents":[{"id":"gone"}]}');
  expect((await w.apply('clean')).code).toBe(0);
  expect(there(mine, `${mine}.tmp`, ...others)).toEqual([false, false, true, true, true, true]);
  expect(there(path.join(w.backup, 'oracle.db'), path.join(w.backup, 'manifest.json'))).toEqual([true, true]);
});
