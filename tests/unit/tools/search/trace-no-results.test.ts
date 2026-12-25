// oracle_search trace: true with no results writes nothing and says why (traceError), as the HTTP route refuses with 400.
import { afterAll, expect, test } from 'bun:test';
import { answer, cleanup, ctx, handleSearch, traceRows } from './_trace-kit.ts';

afterAll(cleanup);

test('an empty search makes no trace', async () => {
  const body = answer(await handleSearch(ctx, { query: 'qqxnomatchqqx', mode: 'fts', trace: true }));
  expect(body.results).toHaveLength(0);
  expect(body.traceId).toBeUndefined();
  expect(body.traceError).toContain('at least one result with an id');
  expect(traceRows()).toHaveLength(0);
});
