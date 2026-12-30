/** "I found no note about that" is never said about words that stand in a note, however far apart they stand in it. */
import { afterAll, describe, expect, test } from 'bun:test';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

/** Things of which each fills a paragraph of its own. */
const paragraph = (thing: string) => `${thing} was the matter of the whole morning, and people came and went and gave their opinion about it until`
  + ' everybody was tired and hungry and someone brought rice from the market.';
const embedder = madeUpEmbedder(), byMeaning = ownArra('in-a-note', { embedder: embedder.url }), byWords = ownArra('in-a-note-words');
afterAll(() => embedder.stop());

describe.each([['with an embedder', byMeaning], ['by words alone', byWords]] as const)('%s', (_, here) => {
  test('words of a long note, far from each other', async () => {
    here.put('notes/2026-03-22.md', `${['The pump', 'The roof', 'The bridge'].map(paragraph).join('\n\n')}\n`);
    here.put('notes/2026-03-23.md', 'ป้าหมวยเก็บไขควงไว้ในลิ้นชักล่างสุดของตู้ไม้\n');
    await here.arra(['notes']);
    const { out, code } = await here.arra(['pump and bridge']);
    expect(out).not.toContain('I found no note');
    expect(out).toContain('~/notes/2026-03-22.md');
    expect(code).toBe(0);
  });

  test('one word, in English and in Thai', async () => {
    for (const [word, file] of [['bridge', '2026-03-22.md'], ['ไขควง', '2026-03-23.md']] as const) {
      const { out } = await here.arra([word]);
      expect(out).not.toContain('I found no note');
      expect(out).toContain(`~/notes/${file}`);
    }
  });
});
