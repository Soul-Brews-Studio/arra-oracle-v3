/** The three ways to answer: a note says it, something comes near and is said as that, or there is no note, and the nearest one is shown as the nearest one. */
import { afterAll, describe, expect, test } from 'bun:test';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const NOTES = {
  '2026-03-22.md': 'The ladder stands behind the shed.\n',
  '2026-03-23.md': 'The cat sleeps in the car when it rains, the doctor comes on Monday.\n',
};
const embedder = madeUpEmbedder(), byMeaning = ownArra('tones', { embedder: embedder.url }), byWords = ownArra('tones-words');
afterAll(() => embedder.stop());

describe.each([['with an embedder', byMeaning], ['by words alone', byWords]] as const)('%s', (_, here) => {
  test('the note itself, then whose it is and of when', async () => {
    for (const [name, text] of Object.entries(NOTES)) here.put(`notes/${name}`, text);
    await here.arra(['notes']);
    const { out, code } = await here.arra(['where is the ladder']);
    expect(out).toStartWith('The ladder stands behind the shed.\n   ~/notes/2026-03-22.md, 22 March');
    expect(code).toBe(0);
  });

  test('what only comes near is not said as an answer', async () => {
    const { out, code } = await here.arra(['which car does the doctor drive']);
    expect(out).toStartWith('I am not sure. This comes nearest:\n   The cat sleeps in the car when it rains');
    expect(code).toBe(0);
  });

  test('without a note that is said, and the nearest one is shown as the nearest one', async () => {
    const { out, code } = await here.arra(['what did the doctor sell']);
    expect(out).toStartWith('I found no note about that. The nearest I have:\n   The cat sleeps in the car when it rains');
    expect(code).toBe(1);
  });

  test('when nothing is near, how to tell me', async () => {
    const { out, code } = await here.arra(['passport number']);
    expect(out).toStartWith('I found no note about that.\n');
    expect(out).toContain('   To tell me: arra remember "..."');
    expect(code).toBe(1);
  });
});

test('that it goes by words is said only where it does', async () => {
  expect((await byWords.arra(['passport number'])).out).toContain('I search by words only');
  for (const question of ['passport number', '?']) expect((await byMeaning.arra([question])).out).not.toContain('words only');
});
