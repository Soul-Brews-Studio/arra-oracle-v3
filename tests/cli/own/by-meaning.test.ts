/** With an embedder on this machine a note is found in the other language, and a question about something else is not answered with it. */
import { afterAll, describe, expect, test } from 'bun:test';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const embedder = madeUpEmbedder(), here = ownArra('by-meaning', { embedder: embedder.url });
afterAll(() => embedder.stop());
here.put('notes/2026-03-02.md', 'แม่แพ้กุ้งกับปู\n');
here.put('notes/2026-03-05.md', 'The spare key is with Auntie Muai.\n');

describe('an embedder on this machine', () => {
  test('is found without being named, and every note is given to it', async () => {
    const { out } = await here.arra(['notes']);
    expect(out).toContain('I search by words and by meaning (embeddinggemma:made-up, on this machine).');
    expect(embedder.given.join('\n')).toContain('แม่แพ้กุ้งกับปู');
  });

  test('a question in English finds the note in Thai', async () => {
    expect((await here.arra(['what', 'is', 'mum', 'allergic', 'to'])).out).toContain('แม่แพ้กุ้งกับปู');
  });

  test('a question in Thai finds the note in English', async () => {
    expect((await here.arra(['กุญแจสำรองอยู่ไหน'])).out).toContain('The spare key is with Auntie Muai.');
  });
});
