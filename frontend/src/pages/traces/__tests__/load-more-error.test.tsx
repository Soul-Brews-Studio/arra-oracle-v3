/** #3369: a Load more that fails keeps the rows and says why under the button (it used to fail silently). */
import { expect, test } from 'bun:test';
import { draw, summary } from './kit';
import { INITIAL_LIST, listReducer } from '../listState';
import { TracesListView } from '../TracesListView';

test('the failure is kept as moreError, the rows stay, and the view shows it as an alert', () => {
  let s = listReducer(INITIAL_LIST, { type: 'page', more: false, page: { traces: [summary('a')], total: 5, hasMore: true } });
  s = listReducer(s, { type: 'start', more: true });
  s = listReducer(s, { type: 'fail', more: true, message: 'server down', code: 503 });
  expect(s.status).toBe('ready');
  expect(s.rows.map((r) => r.traceId)).toEqual(['a']);
  expect(s.moreError).toBe('server down');
  const html = draw(<TracesListView traces={s.rows} total={s.total} status={s.status} loadingMore={s.loadingMore} moreError={s.moreError}
    statusFilter="all" project="" query="" onStatus={() => {}} onProject={() => {}} onQuery={() => {}} onMore={() => {}} />);
  expect(html).toContain('data-traces-more-error');
  expect(html).toContain('role="alert"');
  expect(html).toContain('Could not load more: server down');
  expect(html).toContain('data-trace-more');   // the button stays, to try again
  expect(listReducer(s, { type: 'start', more: true }).moreError).toBe('');
});
