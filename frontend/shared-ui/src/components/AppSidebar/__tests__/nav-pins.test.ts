/** The pure shortcut helpers: pinsOf, pinAt, unpin, activePin, dropPin (row -> pinned, pin -> reordered), fitPins, old layouts. */
import { expect, test } from 'bun:test';
import { MENU } from './env';
import { parseLayout } from '../nav-layout';
import { moveUp } from '../nav-moves';
import { PINS, activePin, dropPin, fitPins, knownPins, pinAt, pinsOf, togglePin, unpin, withPins, type PinRef } from '../nav-pins';
import { sectionsToNodes } from '../nodes';

const nodes = sectionsToNodes(MENU, (_k, text) => text);
const known = knownPins(nodes);
const P = (href: string, label = href): PinRef => ({ href, label });
const hrefs = (pins: PinRef[]) => pins.map((p) => p.href);

test('an old saved layout without `pinned` still reads, and has no pins', () => {
  const old = parseLayout(JSON.stringify({ v: 1, order: ['ask'], place: {}, hidden: [] }));
  expect(old).toEqual({ v: 1, order: ['ask'], place: {}, hidden: [] });
  expect(pinsOf(old, known)).toEqual([]);
  expect(pinsOf(null, known)).toEqual([]);
});

test('pinned reads back: bare hrefs and {href,label,icon}; junk entries drop', () => {
  const l = parseLayout(JSON.stringify({ v: 1, order: [], place: {}, hidden: [], pinned: ['/ask', { href: '/x', label: 'X', icon: 'q' }, 7, { href: 3 }, ''] }));
  expect(l?.pinned).toEqual(['/ask', { href: '/x', label: 'X', icon: 'q' }]);
  expect(pinsOf(l, known)).toEqual([{ href: '/ask', label: 'Ask', icon: 'ask' }, { href: '/x', label: 'X', icon: 'q' }]);
});

test('pinsOf drops a bare href the sidebar does not know, and duplicates', () => {
  const l = { v: 1 as const, order: [], place: {}, hidden: [], pinned: ['/gone', '/ask', '/ask'] };
  expect(hrefs(pinsOf(l, known))).toEqual(['/ask']);
});

test('pinAt inserts at an index, and moves a pin that is already there (index counted without it)', () => {
  const a = [P('a'), P('b'), P('c')];
  expect(hrefs(pinAt(a, P('d'), 1))).toEqual(['a', 'd', 'b', 'c']);
  expect(hrefs(pinAt(a, P('a'), 2))).toEqual(['b', 'c', 'a']);
  expect(hrefs(pinAt(a, P('c'), 0))).toEqual(['c', 'a', 'b']);
  expect(hrefs(pinAt(a, P('d'), 99))).toEqual(['a', 'b', 'c', 'd']);
});

test('unpin removes one href and nothing else', () => {
  expect(hrefs(unpin([P('a'), P('b')], 'a'))).toEqual(['b']);
  expect(hrefs(unpin([P('a')], 'zzz'))).toEqual(['a']);
});

test('drop a sidebar row on the shortcuts: it is pinned at the slot, saved as a bare href', () => {
  const one = dropPin(null, known, '/ask', 0);
  expect(one.pinned).toEqual(['/ask']);
  const two = dropPin(one, known, '/summary', 0);
  expect(two.pinned).toEqual(['/summary', '/ask']);
  expect(dropPin(two, known, '/nope', 0)).toBe(two);                     // not a page of the menu: nothing happens
});

test('reorder: a pin dragged along the bar lands at the new slot', () => {
  const l = withPins(null, [P('/summary', 'Summary'), P('/activity', 'Activity'), P('/ask', 'Ask')], known);
  expect(l.pinned).toEqual(['/summary', '/activity', '/ask']);
  expect(dropPin(l, known, 'pin:/summary', 2).pinned).toEqual(['/activity', '/ask', '/summary']);
  expect(dropPin(l, known, 'pin:/ask', 0).pinned).toEqual(['/ask', '/summary', '/activity']);
});

test('togglePin (the keyboard Pin button) pins at the end, then unpins', () => {
  const on = togglePin(null, known, '/ask');
  expect(on.pinned).toEqual(['/ask']);
  expect(togglePin(on, known, '/ask').pinned).toEqual([]);
});

test('arranging the sidebar keeps the pins', () => {
  const l = withPins(null, [P('/ask', 'Ask')], known);
  expect(moveUp(nodes, l, '/activity').pinned).toEqual(['/ask']);
});

test('activePin: the most specific pin for the page, query included, or none', () => {
  const pins = [P('/hub'), P('/hub?tab=nodes'), P('/ask')];
  expect(activePin(pins, '/hub', '')).toBe('/hub');
  expect(activePin(pins, '/hub', '?tab=nodes')).toBe('/hub?tab=nodes');
  expect(activePin(pins, '/hub/deep', '')).toBe('/hub');
  expect(activePin(pins, '/asking', '')).toBeUndefined();               // a path prefix is on a segment, not a letter
  expect(activePin(pins, '/ask', '')).toBe('/ask');
  expect(activePin([P('/hub?tab=nodes')], '/hub', '')).toBeUndefined();
  expect(activePin([], '/ask')).toBeUndefined();
});

test('fitPins: all that fit, else what fits beside the +N button', () => {
  expect(fitPins(200, [40, 40, 40], 48)).toBe(3);
  expect(fitPins(100, [40, 40, 40], 48)).toBe(1);                       // 40 + 48 = 88 <= 100, a second would be 128
  expect(fitPins(30, [40, 40], 48)).toBe(0);
  expect(fitPins(500, [], 48)).toBe(0);
  expect(PINS).toBe('#pins');
});
