// POST /api/traces/from-search refuses a blank query with 400 and writes nothing.
import { afterAll, expect, test } from 'bun:test';
import { cleanup, postFromSearch, traceCount } from './_from-search-kit.ts';

afterAll(cleanup);

test('a blank query is refused', async () => {
  const before = traceCount();
  const saved = await postFromSearch({ query: '   ', results: [{ id: 'learning_a' }] });
  expect(saved.status).toBe(400);
  expect(saved.json?.success).toBe(false);
  expect(traceCount()).toBe(before);
});
