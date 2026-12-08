import { expect, test } from 'bun:test';
import { buildVectorCollectionCards } from '../dashboard';

test('a collection card carries the embedding service its health engine row names, and none when it uses the built-in backend', () => {
  const cards = buildVectorCollectionCards(
    { models: {
      named: { collection: 'c_named', model: 'bge-m3', adapter: 'lancedb' },
      plain: { collection: 'c_plain', model: 'bge-m3', adapter: 'lancedb' },
    } },
    { status: 'ok', engines: [
      { key: 'named', collection: 'c_named', ok: true, embedderService: 'gpu' },
      { key: 'plain', collection: 'c_plain', ok: true },
    ] },
  );
  expect(cards.find((c) => c.key === 'named')?.service).toBe('gpu');
  expect(cards.find((c) => c.key === 'plain')?.service).toBeUndefined();
});
