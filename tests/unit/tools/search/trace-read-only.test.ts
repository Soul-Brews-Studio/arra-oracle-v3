// oracle_search is a readOnly tool: under a read-only server or a read-scope token, trace: true writes nothing.
import { afterAll, expect, test } from 'bun:test';
import { answer, cleanup, ctx, FOUND, handleSearch, traceRows, writeAccess } from './_trace-kit.ts';

afterAll(cleanup);

test('a read-only caller gets the results and a traceError, and no trace is written', async () => {
  const body = answer(await writeAccess.withWriteAccess(false, () => handleSearch(ctx, { query: FOUND, mode: 'fts', trace: true })));
  expect(body.results.length).toBeGreaterThan(0);
  expect(body.traceId).toBeUndefined();
  expect(body.traceError).toBe(writeAccess.READ_ONLY_TRACE_ERROR);
  expect(traceRows()).toHaveLength(0);
});
