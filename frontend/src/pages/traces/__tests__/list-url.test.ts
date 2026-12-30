/** #3369: the list asks one page at a time (no hard-coded limit 100), with the filters as params. */
import { expect, test } from 'bun:test';
import { TRACE_PAGE, listUrl } from '../api';

const params = (url: string) => Object.fromEntries(new URL(url, 'http://x').searchParams);

test('first page: limit and offset 0; all = no status param; blanks dropped', () => {
  expect(params(listUrl({ status: 'all', project: '', query: '  ', offset: 0 }))).toEqual({ limit: String(TRACE_PAGE), offset: '0' });
});

test('filters and the next offset', () => {
  expect(params(listUrl({ status: 'distilling', project: 'acme/repo', query: ' auth ', offset: 50 }))).toEqual({
    limit: String(TRACE_PAGE), offset: '50', status: 'distilling', project: 'acme/repo', query: 'auth',
  });
});
