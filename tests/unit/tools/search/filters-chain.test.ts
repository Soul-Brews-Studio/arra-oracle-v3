/** oracle_search_chain takes the same filters: hop 0 and every later hop keep only notes that pass them. */
import { expect, test } from 'bun:test';
import { ctx } from './_filters-fixture.ts';
import { chainSearch } from '@/tools/search/chain.ts';
import { parseSearchFilters } from '@/search/filters.ts';

function chain(raw: Record<string, unknown>) {
  const parsed = parseSearchFilters(raw);
  if (!parsed.ok) throw new Error(parsed.error);
  return chainSearch({ ...ctx, vectorStore: {
    query: async () => ({ ids: ['a-learning', 'o-learning', 'b-finding'], documents: ['x', 'y', 'z'], distances: [0.1, 0.1, 0.1], metadatas: [{}, {}, {}] }),
    queryById: async () => ({ ids: ['o-day', 'a-retro'], documents: ['x', 'y'], distances: [0.1, 0.2], metadatas: [{}, {}] }),
  } as any }, { seedQuery: 'quokka', maxHops: 2, breadth: 5, filters: parsed.filters });
}

test('org=laris-co keeps laris-co notes on every hop', async () => {
  const r = await chain({ org: 'laris-co' });
  expect(r.results.map((x) => x.id).sort()).toEqual(['a-learning', 'a-retro', 'b-finding']);
});

test('no filter keeps them all', async () => {
  expect((await chain({})).results).toHaveLength(5);
});
