/** #3369: a non-OK list answer is drawn, never thrown: a 400 (Everything on a server that cannot list across spaces) names the space problem. */
import { expect, test } from 'bun:test';
import { draw } from './kit';
import { TracesListView, type TracesListProps } from '../TracesListView';

const props = (over: Partial<TracesListProps>): TracesListProps => ({
  traces: [], total: 0, status: 'error', loadingMore: false, statusFilter: 'all', project: '', query: '',
  onStatus: () => {}, onProject: () => {}, onQuery: () => {}, onMore: () => {}, ...over,
});

test('a 400 shows the pick-a-space title and the server words, as an alert', () => {
  const html = draw(<TracesListView {...props({ error: 'all spaces not allowed here', errorCode: 400 })} />);
  expect(html).toContain('role="alert"');
  expect(html).toContain('data-traces-error="400"');
  expect(html).toContain('Traces cannot be listed in this space');
  expect(html).toContain('all spaces not allowed here');
});

test('any other failure shows the generic load title', () => {
  const html = draw(<TracesListView {...props({ error: 'boom', errorCode: 500 })} />);
  expect(html).toContain('Could not load traces');
  expect(html).not.toContain('Traces cannot be listed in this space');
});
