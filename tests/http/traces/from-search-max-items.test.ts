// POST /api/traces/from-search refuses more than MAX_TRACE_HITS results before mapping any of them.
import { afterAll, expect, test } from 'bun:test';
import { MAX_TRACE_HITS } from '@/trace/from-search.ts';
import { cleanup, postFromSearch, traceCount } from './_from-search-kit.ts';

afterAll(cleanup);

test('a list longer than the cap is refused, the cap itself is accepted', async () => {
  const hits = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `doc_${i}` }));
  const before = traceCount();
  const tooMany = await postFromSearch({ query: 'q', results: hits(MAX_TRACE_HITS + 1) });
  expect(tooMany.status).toBeGreaterThanOrEqual(400);
  expect(tooMany.status).toBeLessThan(500);
  expect(traceCount()).toBe(before);
  const atCap = await postFromSearch({ query: 'q', results: hits(MAX_TRACE_HITS) });
  expect(atCap.status).toBe(201);
});
