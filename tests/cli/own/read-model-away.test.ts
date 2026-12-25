/** A model that goes away in the middle of a long reading, or cannot take one of the texts: the other notes get their meaning, and what waits is said. */
import { afterAll, expect, test } from 'bun:test';
import { linesBelow, meant } from '@tests/_support/notes-on-disk.ts';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const MANY = 700, embedder = madeUpEmbedder(), here = ownArra('away', { embedder: embedder.url });
afterAll(() => embedder.stop());
for (let i = 1; i <= MANY; i++) here.put(`notes/${i % 7}/boat${i}.md`, `Boat number ${i} was painted by family ${i * 3} of the river.\n`);

test('it goes away: the notes are read, and so many wait for it', async () => {
  embedder.slow = 40;
  const run = here.start(['notes']);
  while (embedder.given.length < 300) await Bun.sleep(5);
  embedder.down = true;
  const out = await new Response(run.stdout).text(), [, waiting] = /does not answer\. When it does again, I use it; (\d+) notes still wait for it\./.exec(out)!;
  expect(out).toContain(`Read ~/notes: ${MANY} notes.`);
  expect(out).toContain('I search by words only now: the model for the meaning (embeddinggemma:made-up, on this machine)');
  expect(await meant(here.root)).toHaveLength(MANY - Number(waiting));
});

test('it is back: `arra` gives it only those that wait', async () => {
  const has = (await meant(here.root)).length;
  Object.assign(embedder, { down: false, slow: 0 });
  embedder.given.length = 0;
  const { out } = await here.arra([]);
  expect(out).toContain('I search by words and by meaning (embeddinggemma:made-up, on this machine).');
  expect(out).not.toContain('wait');
  expect(embedder.given).toHaveLength(MANY - has);
  expect(await meant(here.root)).toHaveLength(MANY);
});

test('one text that it answers with an error does not stop the others', async () => {
  embedder.refuses = 'poisoned';
  for (let i = 1; i <= 40; i++) here.put(`notes/more/house${i}.md`, `House number ${i} has ${i * 5} windows to the ${i === 17 ? 'poisoned' : 'old'} garden.\n`);
  const { out } = await here.arra([]);
  expect(linesBelow(out, 'I search by words and by meaning (embeddinggemma:made-up, on this machine).')).toEqual([
    '1 note has a part it cannot take: that I find by its words only.',
  ]);
  expect(await meant(here.root)).toHaveLength(MANY + 39);
  expect((await here.arra(['poisoned', 'garden'])).out).toContain('House number 17 has 85 windows');
});

test('notes that are too short to have a meaning wait for nothing, however many they are', async () => {
  for (let i = 1; i <= 450; i++) here.put(`notes/short/s${i}.md`, `ok ${i}\n`);
  await here.arra([]);
  here.put('notes/mill.md', 'The mill stands by the river since the war.\n');
  expect((await here.arra(['mill', 'river'])).out).not.toContain('by the words only');
  expect(await meant(here.root)).toContain('The mill stands by the river since the war.');
});
