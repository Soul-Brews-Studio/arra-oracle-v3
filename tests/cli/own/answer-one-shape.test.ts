/** Notes of one shape about different things: what room 3 pays is no news of room 1, however alike the two notes are. */
import { afterAll, describe, expect, test } from 'bun:test';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const embedder = madeUpEmbedder(), byMeaning = ownArra('one-shape', { embedder: embedder.url }), byWords = ownArra('one-shape-words');
afterAll(() => embedder.stop());

describe.each([['with an embedder', byMeaning], ['by words alone', byWords]] as const)('%s', (_, here) => {
  test('each room is answered with its own note, the newer ones do not go before it', async () => {
    for (const n of [1, 2, 3]) here.put(`notes/2026-0${n + 1}-01.md`, `Room ${n} pays ${n}4,500 baht on the first of the month now.\n`);
    await here.arra(['notes']);
    for (const n of [1, 2, 3]) {
      const { out } = await here.arra([`what does room ${n} pay`]), first = out.split('\n').find((line) => line.trimStart().startsWith('Room '));
      expect(first).toContain(`Room ${n} pays ${n}4,500 baht`);
      expect(out).not.toContain('Before that');
    }
  });
});
