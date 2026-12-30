/** The own arra lives in ~/arra, or in ~/arra-notes where ~/arra is something else already. What is there is never touched. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

test('a folder arra that is something else stays what it is', async () => {
  const here = ownArra('place-taken');
  here.put('arra/main.c', 'int main() {}\n');
  expect((await here.arra(['remember', 'The well is dry.'])).out).toContain('I live in ~/arra-notes: what you tell me is kept there.');
  expect((await here.arra(['how is the well'])).out).toContain('The well is dry.');
  expect(fs.readdirSync(here.root)).toEqual(['main.c']);
});

test('where both are something else, nothing is made and the way out is said', async () => {
  const here = ownArra('both-taken');
  here.put('arra/main.c', 'x\n');
  here.put('arra-notes/letter.txt', 'x\n');
  const { code, err } = await here.arra(['remember', 'The well is dry.']);
  expect(err).toBe('~/arra and ~/arra-notes are something else already, and I need one of them. Rename one, then type the same once more.\n');
  expect(code).toBe(1);
  expect([fs.readdirSync(here.root), fs.readdirSync(path.join(here.home, 'arra-notes'))]).toEqual([['main.c'], ['letter.txt']]);
});

test('what was told is found again when the settings are gone', async () => {
  const here = ownArra('settings-gone');
  await here.arra(['remember', 'The well is dry.']);
  fs.renameSync(path.join(here.root, '.arra'), path.join(here.home, 'away'));
  expect((await here.arra(['how is the well'])).out).toContain('The well is dry.');
});

test('a folder only this person can look into', async () => {
  const here = ownArra('private-folder');
  await here.arra(['remember', 'The well is dry.']);
  expect((fs.statSync(here.root).mode & 0o777).toString(8)).toBe('700');
});
