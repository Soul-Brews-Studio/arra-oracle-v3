/** #3369: the empty list says how traces are made, and never points at the git /trace command (it writes no trace). */
import { expect, test } from 'bun:test';
import { draw } from './kit';
import { EmptyTraces } from '../TracesListView';

test('no traces: the ways traces are made, no /trace', () => {
  const html = draw(<EmptyTraces />);
  expect(html).toContain('No traces yet');
  expect(html).toContain('oracle_trace');
  expect(html).toContain('Save as trace');
  expect(html).not.toMatch(/(^|[\s>])\/trace\b/);
});

test('a filter that matches nothing says so instead', () => {
  const html = draw(<EmptyTraces filtered />);
  expect(html).toContain('No traces match these filters');
  expect(html).not.toContain('oracle_trace');
});
