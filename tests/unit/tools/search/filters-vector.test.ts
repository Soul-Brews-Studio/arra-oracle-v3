/** oracle_search mode=vector: every filter applies to vector hits, and a filtered search asks the store wider. */
import { expect, test } from 'bun:test';
import { addNoise, asked, rank, search } from './_filters-fixture.ts';
import { SEED } from '@tests/_support/search-filters-seed.ts';

const vector = (input: Record<string, unknown>) => search({ mode: 'vector', ...input });

test('org, projects, type and tag on the vector leg', async () => {
  expect((await vector({ org: 'laris-co' })).ids).toEqual(['a-learning', 'a-retro', 'b-finding', 'm-learning']);
  expect((await vector({ project: ['github.com/laris-co/alpha', 'github.com/other-org/gamma'] })).ids).toEqual(['a-learning', 'a-retro', 'o-learning', 'u-learning']);
  expect((await vector({ type: ['finding', 'discord-day'] })).ids).toEqual(['b-finding', 'o-day']);
  expect((await vector({ tag: 'ops,infra', match: 'all' })).ids).toEqual(['a-learning', 'o-learning']);
  expect((await vector({ org: 'laris-co', type: 'learning', tag: 'ops' })).ids).toEqual(['a-learning']);
});

test('300 better-ranked notes of another org do not empty a filtered page', async () => {
  const noise = addNoise(300);
  rank([...noise, ...SEED]);
  asked.length = 0;
  const r = await vector({ org: 'other-org', limit: 3 });
  expect(r.ids).toEqual(['o-day', 'o-learning']);
  expect(asked.length).toBeGreaterThan(1);
  rank(SEED);
});
