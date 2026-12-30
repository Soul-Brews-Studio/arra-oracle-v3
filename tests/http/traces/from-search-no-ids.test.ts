// POST /api/traces/from-search refuses results without one id with 400 and writes nothing.
import { afterAll, expect, test } from 'bun:test';
import { cleanup, postFromSearch, traceCount } from './_from-search-kit.ts';

afterAll(cleanup);

test('no hit with an id is refused', async () => {
  const before = traceCount();
  for (const results of [[], [{ content: 'no id' }, null, 'text']]) {
    const saved = await postFromSearch({ query: 'q', results });
    expect(saved.status).toBe(400);
    expect(saved.json?.error).toContain('at least one result with an id');
  }
  expect(traceCount()).toBe(before);
});
