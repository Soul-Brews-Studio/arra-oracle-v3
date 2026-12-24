/** arrange(nodes, layout): the person's group order, row order, rows moved to another group, hidden rows and groups gone. */
import './env';
import { expect, test } from 'bun:test';
import { MENU } from './env';
import { arrange, arrangeAll, type NavLayout } from '../nav-layout';
import { sectionsToNodes } from '../nodes';

const nodes = sectionsToNodes(MENU, (_, text) => text);
const layout = (l: Partial<NavLayout>): NavLayout => ({ v: 1, order: [], place: {}, hidden: [], ...l });
const shape = (n: ReturnType<typeof arrange>) => n.map((g) => [g.key, (g.children ?? []).map((r) => r.path)]);

test('no layout: the server order, untouched', () => {
  expect(arrange(nodes, null)).toBe(nodes);
});

test('groups reorder', () => {
  expect(arrange(nodes, layout({ order: ['ask', 'overview', 'hub'] })).map((g) => g.key)).toEqual(['ask', 'overview', 'hub']);
});

test('rows reorder inside a group', () => {
  const out = arrange(nodes, layout({ order: ['/activity', '/summary'] }));
  expect(shape(out)[0]).toEqual(['overview', ['/activity', '/summary']]);
});

test('a row moves to another group, and keeps its own key', () => {
  const out = arrange(nodes, layout({ place: { '/ask': 'overview' } }));
  expect(shape(out)).toEqual([['overview', ['/summary', '/activity', '/ask']], ['hub', ['/hub', '/hub?tab=nodes']]]);   // ask is left with no row: dropped
  expect(out[0].children?.at(-1)?.key).toBe('ask/0');
});

test('hidden rows and groups are gone from the sidebar and returned apart', () => {
  const l = layout({ hidden: ['/activity', 'hub'] });
  expect(shape(arrange(nodes, l))).toEqual([['overview', ['/summary']], ['ask', ['/ask']]]);
  expect(arrangeAll(nodes, l).hidden.map((n) => n.label)).toEqual(['Activity', 'Hub']);
});
