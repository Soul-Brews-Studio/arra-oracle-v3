/** More than half of a folder's files gone at once, or all of it: that is more likely a disk that is not there than a wish. The notes stay known. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { known } from '@tests/_support/notes-on-disk.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const here = ownArra('half'), at = (name: string) => path.join(here.home, name), count = () => Object.keys(known(here.root)).length;
for (let i = 1; i <= 24; i++) here.put(`notes/boats/boat${i}.md`, `Boat number ${i} belongs to family ${i} of the river.\n`);
here.put('notes/harbour.md', 'The harbour master is Somsak.\n');
const ask = async () => (await here.arra(['who', 'is', 'the', 'harbour', 'master'])).out;

test('most of the files are gone: their notes are kept, and what lets them go is said', async () => {
  await here.arra(['notes']);
  fs.renameSync(at('notes/boats'), at('boats-elsewhere'));
  expect(await ask()).toContain('(24 files of ~/notes are gone, more than half: I keep their notes. To let them go: arra again)');
  expect(count()).toBe(25);
});

test('they are back: nothing is said, nothing is read twice', async () => {
  fs.renameSync(at('boats-elsewhere'), at('notes/boats'));
  expect(await ask()).not.toContain('(');
  expect(count()).toBe(25);
});

test('the whole folder is not there', async () => {
  fs.renameSync(at('notes'), at('unplugged'));
  const out = await ask();
  expect(out).toContain('(~/notes is not there now; I still know its notes.)');
  expect(out).toContain('The harbour master is Somsak.');
  expect(count()).toBe(25);
});

test('the folder has another name now and is named so: its notes went along', async () => {
  const { out } = await here.arra(['unplugged']);
  expect(out).toContain('(25 notes moved, like ~/notes/');
  expect(out).toContain('(~/notes is not there now. To leave it out: arra forget ~/notes)');
  expect(Object.keys(known(here.root)).every((name) => name.startsWith('mine/unplugged/'))).toBe(true);
  expect(count()).toBe(25);
});

test('the folder may not be opened', async () => {
  fs.chmodSync(at('unplugged'), 0);
  try { expect(await ask()).toContain('(I may not open ~/unplugged now; I still know its notes.)'); } finally { fs.chmodSync(at('unplugged'), 0o700); }
  expect(count()).toBe(25);
});
