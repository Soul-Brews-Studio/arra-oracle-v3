/** Folders and files that are given to `arra`: several at once, one that is not there, one file, and what the shell makes of a star. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const here = ownArra('places'), place = (name: string) => path.join(here.home, name);
here.put('notes/a.md', 'The well is dry.\n');
here.put('notes/b.md', 'The kiln fires on Friday.\n');
here.put('my plans/c.md', 'The boat is at the pier.\n');

test('one that is not there, before there is an arra: said, and none is made', async () => {
  const { code, out } = await here.arra([place('nots')]);
  expect([code, out]).toEqual([1, 'There is no folder ~/nots.\n']);
  expect(fs.existsSync(here.root)).toBe(false);
});

test('one file is no folder: the line for its folder is said', async () => {
  const said = 'That is one file, and I read folders. It lies in ~/notes:\n   arra ~/notes\n';
  expect((await here.arra([place('notes/a.md')])).out).toBe(said);
  expect((await here.arra([place('notes/a.md'), place('notes/b.md')])).out).toBe(said); // arra ~/notes/*.md
});

test('several folders are read one after the other, and the one that is missing is named', async () => {
  const { code, out } = await here.arra([place('notes'), place('nowhere'), place('my plans')]);
  expect(out).toContain('There is no folder ~/nowhere.\n');
  expect(code).toBe(1);
  expect((await here.arra(['how is the well'])).out).toContain('The well is dry.');
  expect((await here.arra(['where is the boat'])).out).toContain('The boat is at the pier.');
});
