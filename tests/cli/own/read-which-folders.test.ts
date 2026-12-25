/** Which folders are read: not the whole disk, not where an arra keeps its index; one that lies in another is read once, whichever was named first. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { known, linesBelow } from '@tests/_support/notes-on-disk.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const here = ownArra('which'), names = () => Object.keys(known(here.root)).sort();
here.put('notes/a.md', 'The harbour master is Somsak.\n');
here.put('notes/sub/b.md', 'The bakery opens at six.\n');

test('the whole disk is not read', async () => {
  const { out, code } = await here.arra(['/']);
  expect(out).toContain('That is the whole disk, with every program on it. Name a folder of notes, or your home: arra ~');
  expect(code).toBe(1);
});

test('a folder above one that is read leaves that one to itself', async () => {
  await here.arra(['notes/sub']);
  const { out } = await here.arra(['notes']);
  expect(out).toContain('Read ~/notes: 1 note.');
  expect(linesBelow(out, 'Not read:')).toEqual(['1 folder that I read on its own: sub']);
  expect(names()).toEqual(['mine/notes/a.md', 'mine/sub/b.md']);
});

test('a folder in one that is read is a part of it, and is not read twice', async () => {
  here.put('notes/deep/c.md', 'The ferry has two decks.\n');
  here.put('notes/deep/empty.md', '');
  const { out, code } = await here.arra(['notes/deep']);
  expect(out).toContain('~/notes/deep is read already, as a part of ~/notes: 1 note.');
  expect(linesBelow(out, 'Not read:')).toEqual(['1 empty file: empty.md']);
  expect(names().filter((name) => name.endsWith('c.md'))).toEqual(['mine/notes/deep/c.md']);
  expect(code).toBe(0);
});

test('the home as a whole: what programs keep there is passed over, and said', async () => {
  here.put('Library/Thing/readme.md', 'A program keeps this.\n');
  here.put('papers/d.md', 'The pharmacy closes at five.\n');
  const { out } = await here.arra([here.home]);
  expect(out).toContain('Read ~: 1 note.');
  expect(out).toContain('1 folder that a program fills: Library');
  expect(out).toContain('folders that I read on their own, like arra');
  expect(names().some((name) => name.includes('Library'))).toBe(false);
});

test('its own folder is one of them already, and its index is no folder of notes', async () => {
  await here.arra(['remember', 'the', 'lamp', 'is', 'green']);
  expect((await here.arra([here.root])).out).toContain('Read again ~/arra: 1 note, nothing new.');
  for (const place of ['arra/.arra', 'other/.arra/put-aside']) {
    here.put('other/.arra/arra.json', '{"version":1}');
    here.put('other/.arra/put-aside/old.md', 'Put aside by another arra.\n');
    const { out, code } = await here.arra([path.join(here.home, place)]);
    expect(out).toContain('an arra keeps its index. Notes do not lie there: nothing was read.');
    expect(code).toBe(1);
  }
  expect(names().some((name) => name.includes('old.md'))).toBe(false);
});

test('a link that is named is read as the folder it leads to, once', async () => {
  here.put('.far/away/e.md', 'The mill stands by the river.\n');
  fs.symlinkSync(path.join(here.home, '.far/away'), path.join(here.home, 'linked'));
  expect((await here.arra(['./linked'])).out).toContain('Read ~/linked: 1 note.');
  expect((await here.arra([path.join(here.home, '.far/away')])).out).toContain('~/.far/away is read already, as a part of ~/linked: 1 note.');
});

test('a file, and a folder that is not there', async () => {
  expect((await here.arra(['./notes/a.md'])).code).toBe(1);
  expect((await here.arra(['./nowhere'])).out).toContain('There is no folder ~/nowhere.');
});

test('one that may not be opened is said so, and not asked for again', async () => {
  const other = ownArra('which-shut'), shut = path.dirname(other.put('shut/f.md', 'Behind a door.\n'));
  other.put('notes/a.md', 'The harbour master is Somsak.\n');
  await other.arra(['notes']);
  fs.chmodSync(shut, 0);
  try {
    const { err, code } = await other.arra(['./shut']);
    expect(err).toBe('I may not read ~/shut.\n   To let me: chmod u+rx ~/shut\n');
    expect(code).toBe(1);
    expect((await other.arra(['harbour', 'master'])).out).not.toContain('~/shut');
  } finally { fs.chmodSync(shut, 0o700); }
});
