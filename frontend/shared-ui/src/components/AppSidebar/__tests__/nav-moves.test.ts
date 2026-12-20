/** moveUp / moveDown / moveTo / hide / show / reset, on the saved layout. */
import './env';
import { expect, test } from 'bun:test';
import { MENU } from './env';
import { GROUPS, HIDDEN, arrange } from '../nav-layout';
import { hide, moveDown, moveTo, moveUp, reset, show } from '../nav-moves';
import { sectionsToNodes } from '../nodes';

const nodes = sectionsToNodes(MENU, (_, text) => text);
const shape = (l: ReturnType<typeof moveUp>) => arrange(nodes, l).map((g) => [g.key, (g.children ?? []).map((r) => r.path)]);

test('moveDown walks a row down, then into the next group', () => {
  let l = moveDown(nodes, null, '/summary');
  expect(shape(l)[0]).toEqual(['overview', ['/activity', '/summary']]);
  l = moveDown(nodes, l, '/summary');
  expect(shape(l)).toEqual([['overview', ['/activity']], ['hub', ['/summary', '/hub', '/hub?tab=nodes']], ['ask', ['/ask']]]);
});

test('moveUp walks a group up, and stops at the top', () => {
  const l = moveUp(nodes, null, 'hub');
  expect(arrange(nodes, l).map((g) => g.key)).toEqual(['hub', 'overview', 'ask']);
  expect(arrange(nodes, moveUp(nodes, l, 'hub')).map((g) => g.key)).toEqual(['hub', 'overview', 'ask']);
});

test('moveTo puts a row in a group at an index, and a group among the groups', () => {
  expect(shape(moveTo(nodes, null, '/ask', 'overview', 1))[0]).toEqual(['overview', ['/summary', '/ask', '/activity']]);
  expect(arrange(nodes, moveTo(nodes, null, 'ask', GROUPS, 0)).map((g) => g.key)).toEqual(['ask', 'overview', 'hub']);
  // a group cannot go into a group, a row cannot go among the groups
  expect(shape(moveTo(nodes, null, 'ask', 'hub', 0))).toEqual(shape(moveTo(nodes, null, '/nope', GROUPS, 0)));
});

test('hide takes a row or a group out; show puts a row back at the end of the group it came from', () => {
  let l = moveTo(nodes, null, '/activity', 'hub', 0);
  l = hide(nodes, l, '/activity');
  expect(l.hidden).toEqual(['/activity']);
  expect(shape(l)[0]).toEqual(['overview', ['/summary']]);
  l = show(nodes, l, '/activity');
  expect(shape(l)[1]).toEqual(['hub', ['/hub', '/hub?tab=nodes', '/activity']]);
  expect(arrange(nodes, hide(nodes, null, 'hub')).map((g) => g.key)).toEqual(['overview', 'ask']);
  expect(arrange(nodes, moveTo(nodes, null, 'hub', HIDDEN, 0)).map((g) => g.key)).toEqual(['overview', 'ask']);
});

test('reset is no layout at all: the server order', () => {
  expect(reset()).toBeNull();
  expect(arrange(nodes, reset())).toBe(nodes);
});
