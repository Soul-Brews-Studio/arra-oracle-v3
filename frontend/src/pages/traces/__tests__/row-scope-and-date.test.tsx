/** #3369: a row shows its scope, and the date when it is not from today (rows from different days looked the same). */
import { expect, test } from 'bun:test';
import { draw, summary } from './kit';
import { TraceRow, rowTime } from '../TraceRow';

test('the scope chip', () => {
  const html = draw(<TraceRow row={summary('t', { scope: 'cross-project' })} />);
  expect(html).toContain('data-chip="scope:cross-project"');
  expect(html).toContain('cross-project');
});

test('today = time only; another day = a longer text; another year adds the year', () => {
  const now = new Date(2026, 11, 22, 15, 0).getTime();
  const today = rowTime(new Date(2026, 11, 22, 9, 5).getTime(), now, 'en-US');
  const lastWeek = rowTime(new Date(2026, 11, 15, 9, 5).getTime(), now, 'en-US');
  const lastYear = rowTime(new Date(2025, 11, 15, 9, 5).getTime(), now, 'en-US');
  expect(today).not.toContain('Dec');
  expect(lastWeek).toContain('Dec');
  expect(lastWeek).toContain('15');
  expect(lastWeek).not.toContain('2026');
  expect(lastYear).toContain('2025');
});
