/** What is put aside stays, all of it: two notes that have one name and leave on the same day lie beside each other, and neither is written over. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const own = ownArra('keeps-all'), aside = path.join(own.root, '.arra/put-aside');
const texts = () => [...new Bun.Glob('**/*.md').scanSync(aside)].map((file) => fs.readFileSync(path.join(aside, file), 'utf8').trim()).sort();

test('two that were told, begin alike and are forgotten', async () => {
  const cake = 'For Sunday we need the milk, the eggs, the flour and the salt: a cake.', bread = cake.replace('a cake', 'bread');
  for (const words of [cake, bread]) {
    await own.arra(['remember', words]);
    expect((await own.arra(['forget', 'that'])).code).toBe(0);
  }
  expect(texts()).toEqual([cake, bread].sort());
});

test('a file that was deleted, written anew and deleted again: the same words are kept once, other words beside them', async () => {
  const before = texts(), file = path.join(own.home, 'notes/well.md');
  own.put('notes/roof.md', 'The roof leaks over the stairs.\n');
  for (const words of ['The well is nine metres deep.', 'The well is nine metres deep.', 'The well is dry.']) {
    own.put('notes/well.md', `${words}\n`);
    await own.arra(['notes']);
    fs.renameSync(file, path.join(own.home, `${Date.now()}.gone`));
    await own.arra(['notes']);
  }
  expect(texts()).toEqual([...before, 'The well is dry.', 'The well is nine metres deep.'].sort());
});
