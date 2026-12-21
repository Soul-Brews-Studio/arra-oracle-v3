/** #3369: the server accepts status=distilling, so the list has a Distilling tab with its own label. */
import { expect, test } from 'bun:test';
import { draw } from './kit';
import { STATUS_TABS, TracesListView } from '../TracesListView';

test('the tab is there, labelled, and selected when chosen', () => {
  expect(STATUS_TABS).toContain('distilling');
  const html = draw(<TracesListView traces={[]} total={0} status="ready" loadingMore={false} statusFilter="distilling" project="" query=""
    onStatus={() => {}} onProject={() => {}} onQuery={() => {}} onMore={() => {}} />);
  expect(html).toMatch(/aria-selected="true"[^>]*data-trace-filter="distilling"[^>]*>Distilling</);
});
