/** Nothing that lies in a folder and is not read is passed over in silence: one line for each kind, with how many there are, one of them by name, and why. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { linesBelow, stateOf } from '@tests/_support/notes-on-disk.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const here = ownArra('left-out'), folder = path.join(here.home, 'notes'), shut = [path.join(folder, 'shut.md'), path.join(folder, 'locked')];
beforeAll(() => {
  here.put('notes/plain.md', 'The harbour master is Somsak.\n');
  here.put('notes/empty.md', '');
  here.put('notes/blanks.md', ' \n\n\t\n');
  here.put('notes/huge.md', 'boats '.repeat(500_000));
  fs.writeFileSync(path.join(folder, 'picture.md'), Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), Buffer.alloc(200)]));
  here.put('notes/page.html', '<p>');
  here.put('notes/photo.jpg', '\xff');
  here.put('elsewhere/far.md', 'Far away.\n');
  fs.symlinkSync(path.join(folder, 'plain.md'), path.join(folder, 'link-to-a-file.md'));
  fs.symlinkSync(path.join(here.home, 'elsewhere'), path.join(folder, 'link-to-a-folder'));
  fs.symlinkSync(folder, path.join(folder, 'link-in-a-circle'));
  here.put('notes/.hidden/secret.md', 'Hidden.\n');
  here.put('notes/node_modules/thing/readme.md', 'A program.\n');
  here.put('notes/code/boat/.git/HEAD', 'ref\n');
  here.put('notes/code/boat/readme.md', 'A program about boats.\n');
  here.put('notes/code/boat/ψ/memory/why.md', 'We chose oak because it floats.\n');
  here.put('notes/code/boat/ψ/learn/some/one/origin/readme.md', 'A copy of another program.\n');
  here.put('notes/shut.md', 'Behind a door.\n');
  here.put('notes/locked/in.md', 'Behind another door.\n');
  for (const place of shut) fs.chmodSync(place, 0);
});
afterAll(() => { for (const place of shut) fs.chmodSync(place, 0o700); });

test('a line for each kind: how many, one of them, and why', async () => {
  const before = stateOf(folder), { out, code } = await here.arra(['notes']);
  expect(out).toContain('Read ~/notes: 2 notes.');
  expect(linesBelow(out, 'Not read:')).toEqual([
    '2 other files, like page.html (.html, .jpg; I read .md and .txt)',
    '2 empty files, like empty.md',
    '1 file over 2 MB: huge.md',
    '1 file that holds no text: picture.md',
    '2 files or folders I may not open, like locked',
    '3 links, like link-in-a-circle (I do not follow links: name the folder one leads to)',
    '1 hidden file or folder: .hidden',
    '1 folder that a program fills: node_modules',
    '1 copy of a program below ψ/learn: code/boat/ψ/learn/some/one/origin',
    '1 git clone: code/boat (of a clone only its ψ, where notes lie; name one for all of it)',
  ]);
  expect(code).toBe(0);
  expect(stateOf(folder)).toEqual(before);
});

test('`arra` says that something there is not read, and what to type', async () => {
  expect((await here.arra([])).out).toContain('   4 files or folders in ~/notes I do not read. Which, and why: arra ~/notes');
});

test('a question says it only of what was not there before', async () => {
  expect((await here.arra(['oak', 'floats'])).out).not.toContain('Not read');
  here.put('notes/second.md', 'boats '.repeat(500_000));
  expect((await here.arra(['oak', 'floats'])).out).toContain('(Not read in ~/notes: 1 file over 2 MB: second.md)');
  expect((await here.arra(['oak', 'floats'])).out).not.toContain('Not read');
});

test('what may be opened again is read at the next question', async () => {
  for (const place of shut) fs.chmodSync(place, 0o700);
  const { out } = await here.arra(['behind', 'another', 'door']);
  expect(out).toContain('(2 new or changed notes in ~/notes)');
  expect(out).toContain('~/notes/locked/in.md');
});
