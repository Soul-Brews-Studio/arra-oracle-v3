/** #3369: the detail page shows where a trace sits in its dig tree: a parent link and child links to /traces/<id>. */
import { expect, test } from 'bun:test';
import { draw, trace } from './kit';
import { NO_EXTRAS } from '../detail';
import { TraceDetailView } from '../TraceDetailView';

const view = (family = NO_EXTRAS.family) =>
  draw(<TraceDetailView trace={trace('t')} status="ready" extras={{ ...NO_EXTRAS, family }} onDistill={() => {}} />);

test('parent and children link to their traces; an unread one shows its id', () => {
  const html = view({ parent: { traceId: 'up', query: 'the parent' }, children: [{ traceId: 'c1', query: 'child one' }, { traceId: 'c2abcdef99', query: '' }] });
  expect(html).toContain('data-trace-family-section');
  expect(html).toContain('href="/traces/up"');
  expect(html).toContain('the parent');
  expect(html).toContain('href="/traces/c1"');
  expect(html).toContain('href="/traces/c2abcdef99"');
  expect(html).toContain('c2abcdef');
  expect(html).toContain('Dug from this (2)');
});

test('no parent and no children: no section', () => {
  expect(view()).not.toContain('data-trace-family-section');
});
