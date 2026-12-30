// oracle_search trace: true (or 'true') saves the results as one trace and returns its traceId.
import { afterAll, expect, test } from 'bun:test';
import { answer, cleanup, ctx, FOUND, handleSearch, traceRows } from './_trace-kit.ts';

afterAll(cleanup);

test('trace: true and trace: "true" each write one trace and answer with its id', async () => {
  for (const trace of [true, 'true'] as const) {
    const body = answer(await handleSearch(ctx, { query: FOUND, mode: 'fts', trace, sessionId: 'sess-1' }));
    expect(body.results.length).toBeGreaterThan(0);
    expect(body.traceId).toBeString();
    expect(body.traceError).toBeUndefined();
    const row = traceRows().find((r) => r.traceId === body.traceId);
    expect(row?.query).toBe(FOUND);
    expect(row?.sessionId).toBe('sess-1');
  }
  expect(traceRows()).toHaveLength(2);
});
