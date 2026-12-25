/** An embedder that does not answer any more: the notes are found by their words, and where that finds nothing it is said why. */
import { afterAll, expect, test } from 'bun:test';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const embedder = madeUpEmbedder(), here = ownArra('away', { embedder: embedder.url });
afterAll(() => embedder.stop());

test('while it answers, a note is found in the other language', async () => {
  here.put('notes/2026-03-02.md', 'แม่แพ้กุ้งกับปู\n');
  here.put('notes/2026-03-22.md', 'The spare key is with Auntie Muai.\n');
  await here.arra(['notes']);
  expect((await here.arra(['what is mum allergic to'])).out).toContain('แม่แพ้กุ้งกับปู');
});

test('when it goes away between the search and the reading, the words still answer', async () => {
  const before = embedder.given.length;
  Object.defineProperty(embedder, 'down', { configurable: true, get: () => embedder.given.length > before });
  const { out, code } = await here.arra(['who has the spare key']);
  expect(embedder.given.length).toBeGreaterThan(before); // the search was answered
  expect(out).toStartWith('The spare key is with Auntie Muai.\n');
  expect(code).toBe(0);
});

test('when it is away, the words answer, and "no note" is said with its reason', async () => {
  Object.defineProperty(embedder, 'down', { configurable: true, value: true });
  expect((await here.arra(['who has the spare key'])).out).toStartWith('The spare key is with Auntie Muai.\n');
  const { out, code } = await here.arra(['what is mum allergic to']);
  expect(out).toContain('I found no note about that.\nWhat finds a note by its meaning does not answer now, so I searched by words only.');
  expect(code).toBe(1);
});
