/** The meaning of the notes: a model that comes later is found by itself, what changed is known by its new words only, and what was lost is made anew. */
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { meant } from '@tests/_support/notes-on-disk.ts';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const embedder = madeUpEmbedder(), here = ownArra('meaning', { embedder: embedder.url });
afterAll(() => embedder.stop());
here.put('notes/key.md', 'The spare key hangs behind the ladder.\n');
here.put('notes/food.md', 'Mother is allergic to shrimp and crab.\n');
const inThai = async () => (await here.arra(['กุญแจสำรองอยู่ไหน'])).out, KEY = 'The spare key hangs behind the ladder.';

test('without a model the search goes by words, and that is said', async () => {
  const { out } = await here.arra(['notes'], { env: { ARRA_EMBEDDERS: 'none' } });
  expect(out).toContain('I search by words only: ask with words that stand in the note.');
});

test('one that is there later is found by a question, and every note gets its meaning', async () => {
  const out = await inThai();
  expect(out).toContain('(There is a model for the meaning on this machine now, embeddinggemma:made-up: I understand other words too from here on.)');
  expect(out).toContain(KEY);
  expect(await meant(here.root)).toEqual(['Mother is allergic to shrimp and crab.', KEY]);
});

test('a changed note is known by its new words only, and one that is gone not at all', async () => {
  here.put('notes/key.md', 'The spare key is with Auntie Muai now.\n');
  expect(await inThai()).toContain('The spare key is with Auntie Muai now.');
  expect(await meant(here.root)).toEqual(['Mother is allergic to shrimp and crab.', 'The spare key is with Auntie Muai now.']);
  fs.rmSync(path.join(here.home, 'notes/food.md'));
  await inThai();
  expect(await meant(here.root)).toEqual(['The spare key is with Auntie Muai now.']);
});

test('another model appears: nothing changes; the one in use is taken away: the other one is used, for every note', async () => {
  here.put('notes/key.md', `${KEY}\n`);
  await inThai();
  embedder.models = ['embeddinggemma:other', 'embeddinggemma:made-up'];
  expect((await here.arra([])).out).toContain('(embeddinggemma:made-up, on this machine)');
  embedder.models = ['embeddinggemma:other'];
  expect((await here.arra([])).out).toContain('I search by words and by meaning (embeddinggemma:other, on this machine).');
  expect(await meant(here.root)).toEqual([KEY]);
  expect(await inThai()).toContain(KEY);
});

test('what was kept of the meaning is lost or damaged: `arra` says so and makes it anew', async () => {
  const store = path.join(here.root, '.arra/lancedb'), damage = [
    () => fs.renameSync(store, path.join(here.home, 'gone')),
    () => { for (const file of fs.readdirSync(store, { recursive: true }) as string[]) if (/\.(?:lance|manifest)$/.test(file)) cut(path.join(store, file)); },
  ];
  for (const hurt of damage) {
    hurt();
    expect(await inThai()).not.toContain(KEY);
    expect((await here.arra([])).out).toContain('(What I knew of the meaning of 1 note was lost or damaged. I find it anew.)');
    expect(await inThai()).toContain(KEY);
  }
});
const cut = (file: string) => { if (fs.statSync(file).isFile()) fs.truncateSync(file, 20); };
