/** A model whose distances nobody measured: it finds a note in the other language as well, but only the words of a note make an answer sure. */
import { afterAll, expect, test } from 'bun:test';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const embedder = madeUpEmbedder('bge-m3:made-up'), here = ownArra('other-model', { embedder: embedder.url });
afterAll(() => embedder.stop());

test('what is near by its meaning is not said as sure', async () => {
  here.put('notes/2026-03-22.md', 'The spare key is with Auntie Muai.\n');
  here.put('notes/2026-03-02.md', 'แม่แพ้กุ้งกับปู\n');
  expect((await here.arra(['notes'])).out).toContain('by meaning (bge-m3:made-up, on this machine)');
  expect((await here.arra(['กุญแจสำรองอยู่ไหน'])).out).toStartWith('I am not sure. This comes nearest:\n   The spare key is with Auntie Muai.\n');
});

test('what has all the words of the question is', async () => {
  expect((await here.arra(['where is the spare key'])).out).toStartWith('The spare key is with Auntie Muai.\n');
});
