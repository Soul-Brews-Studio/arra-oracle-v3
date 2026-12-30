// oracle_search without trace (or trace: false) writes no trace_log row and answers without traceId.
import { afterAll, expect, test } from 'bun:test';
import { answer, cleanup, ctx, FOUND, handleSearch, traceRows } from './_trace-kit.ts';

afterAll(cleanup);

test('a plain search leaves trace_log as it was', async () => {
  const before = traceRows().length;
  for (const input of [{ query: FOUND, mode: 'fts' as const }, { query: FOUND, mode: 'fts' as const, trace: false }]) {
    const body = answer(await handleSearch(ctx, input));
    expect(body.results.length).toBeGreaterThan(0);
    expect('traceId' in body).toBe(false);
    expect('traceError' in body).toBe(false);
  }
  expect(traceRows().length).toBe(before);
});
