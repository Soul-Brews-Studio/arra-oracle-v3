/** A second file from the same folder of the same machine: nothing is written over, and what became of each note is said. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { known, packFrom, type Sent } from '@tests/_support/notes-on-disk.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const here = ownArra('take-again'), folder = path.join(here.root, 'from-m5/notes');
const put = (name: string, words: string) => fs.writeFileSync(path.join(folder, name), words);
const there = (name: string) => fs.readFileSync(path.join(folder, name), 'utf8');
const take = async (name: string, sent: Sent) => (await here.arra([await packFrom(path.join(here.home, `${name}.arra-notes`), sent)])).out;
const FIRST = {
  'a.md': 'The harbour master is Somsak.\n', 'b.md': 'The bakery opens at six.\n', 'sub/c.md': 'The pharmacy closes at five.\n',
  'd.md': 'The cinema burned down.\n',
};
const SECOND = {
  'a.md': 'The harbour master is Wichai.\n', 'b.md': 'The bakery opens at five.\n', 'sub/c.md': FIRST['sub/c.md'], 'e.md': 'A new bridge was built.\n',
};
const later = { list: { madeAt: '2026-12-22T10:00:00.000Z' } };

test('the same file twice changes nothing', async () => {
  expect(await take('first', { notes: FIRST })).toContain('4 notes from m5: 4 new.');
  expect(await take('first', { notes: FIRST })).toContain('4 notes from m5: 4 already here.');
  expect(Object.keys(known(here.root))).toHaveLength(4);
});

test('a newer one: changed there, changed here too, new, and one that is not in it any more', async () => {
  put('b.md', 'The bakery opens at seven now.\n');
  const out = await take('second', { notes: SECOND, ...later });
  expect(out).toContain('4 notes from m5: 1 new, 1 already here, 1 changed on m5, 1 changed on m5 and here.');
  expect(out).toContain('Where you changed one too, yours stays and the one from m5 lies beside it: b (from m5).md');
  expect(out).toContain('1 note from before is not in this file any more. It stays here.');
  const [, aside] = /The older one is kept in ~\/(\S+)/.exec(out)!;
  expect(fs.readFileSync(path.join(here.home, aside!, 'a.md'), 'utf8')).toBe(FIRST['a.md']);
  expect(there('a.md')).toBe(SECOND['a.md']);
  expect(there('b.md')).toBe('The bakery opens at seven now.\n');
  expect(there('b (from m5).md')).toBe(SECOND['b.md']);
  expect(there('d.md')).toBe(FIRST['d.md']);
  expect(there('e.md')).toBe(SECOND['e.md']);
});

test('the first one once more, after the newer one: what is here stays', async () => {
  const out = await take('first', { notes: FIRST });
  expect(out).toContain('4 notes from m5: 2 already here, 2 older than what is here.');
  expect(out).toContain('This file was packed before the one I took last, so what is here stays as it is.');
  expect(there('a.md')).toBe(SECOND['a.md']);
});

test('one that was deleted here comes again with the next file', async () => {
  fs.rmSync(path.join(folder, 'e.md'));
  expect(await take('second', { notes: SECOND, ...later })).toContain('1 new, 3 already here.');
  expect(there('e.md')).toBe(SECOND['e.md']);
});

test('another machine of the same name has a folder of its own', async () => {
  const out = await take('other', { notes: { 'a.md': 'The dentist is on the second floor.\n' }, list: { from: 'bbbbbbbbbbbbbbbb' } });
  expect(out).toContain('They lie in ~/arra/from-m5/notes-2.');
  expect(there('a.md')).toBe(SECOND['a.md']);
});
