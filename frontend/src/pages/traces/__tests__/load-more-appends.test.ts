/** #3369: Load more appends the next page after the rows drawn, never twice the same trace. A new first page replaces. */
import { expect, test } from 'bun:test';
import { summary } from './kit';
import { INITIAL_LIST, listReducer } from '../listState';

test('more appends without duplicates; a first page replaces', () => {
  let s = listReducer(INITIAL_LIST, { type: 'page', more: false, page: { traces: [summary('a'), summary('b')], total: 3, hasMore: true } });
  s = listReducer(s, { type: 'start', more: true });
  expect(s.loadingMore).toBe(true);
  s = listReducer(s, { type: 'page', more: true, page: { traces: [summary('b'), summary('c')], total: 3, hasMore: false } });
  expect(s.rows.map((r) => r.traceId)).toEqual(['a', 'b', 'c']);
  expect(s.loadingMore).toBe(false);
  s = listReducer(s, { type: 'page', more: false, page: { traces: [summary('z')], total: 1, hasMore: false } });
  expect(s.rows.map((r) => r.traceId)).toEqual(['z']);
});
