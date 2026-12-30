/** A layout that names pages the menu no longer has is read without them; a page it never saw lands last in its group. */
import './env';
import { expect, test } from 'bun:test';
import { MENU } from './env';
import { arrange, type NavLayout } from '../nav-layout';
import { sectionsToNodes } from '../nodes';

const nodes = sectionsToNodes(MENU, (_, text) => text);

test('unknown ids in order, place and hidden are ignored', () => {
  const l: NavLayout = { v: 1, order: ['gone', '/gone', 'hub'], place: { '/gone': 'overview', '/summary': 'nowhere' }, hidden: ['/gone', 'nope'] };
  const out = arrange(nodes, l);
  expect(out.map((g) => g.key)).toEqual(['hub', 'overview', 'ask']);
  expect(out[1].children?.map((r) => r.path)).toEqual(['/summary', '/activity']);   // a place naming a missing group falls back to the server's
});

test('a new menu item is appended at the end of its group, in server order', () => {
  const l: NavLayout = { v: 1, order: ['overview', 'hub', 'ask', '/activity', '/summary'], place: {}, hidden: [] };
  const grown = sectionsToNodes([{ ...MENU[0], tabs: [...MENU[0].tabs, { label: 'New', path: '/new1' }, { label: 'New2', path: '/new2' }] }, ...MENU.slice(1)], (_, text) => text);
  expect(arrange(grown, l)[0].children?.map((r) => r.path)).toEqual(['/activity', '/summary', '/new1', '/new2']);
});
