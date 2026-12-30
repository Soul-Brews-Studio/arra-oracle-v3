// A remembered note is found by oracle_search (#3432), by default and with tier "memory".
import { afterAll, expect, test } from 'bun:test';
import { ctx, parse, remember, restoreEnv } from '@tests/_support/tier-tool-kit.ts';
import { handleSearch } from '@/tools/search.ts';

afterAll(restoreEnv);
const find = async (query: string, tier?: string) =>
  (parse(await handleSearch(ctx, { query, mode: 'fts', limit: 10, ...(tier ? { tier } : {}) })).results as Array<{ id: string }>).map((r) => r.id);

test('search finds it, tier "memory" returns it, another tier does not', async () => {
  const { id } = parse(await remember({ text: 'the potoroo keeps spare keys in the blue jar', said_by: 'ann' }));
  expect(await find('potoroo')).toEqual([id]);
  expect(await find('potoroo', 'memory')).toEqual([id]);
  expect(await find('potoroo', 'learning')).toEqual([]);
});
