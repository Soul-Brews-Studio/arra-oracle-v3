// ⌘K with nothing typed lists the whole menu in order, so it is a way to go to any page (Nat 2026-12-21).
import { expect, test } from 'bun:test';
import type { SidebarNode } from '@ui-oracle/shared-ui';
import { matchPages } from '../menuMatch';

const nodes: SidebarNode[] = [
  { key: 'search', label: 'Search', children: [{ key: 's/0', label: 'Search', path: '/search' }] },
  { key: 'memory', label: 'Memory', children: [{ key: 'm/0', label: 'Brain', path: '/map?view=brain' }, { key: 'm/1', label: 'Traces', path: '/traces' }] },
  { key: 'settings', label: 'Settings', children: [{ key: 'x/0', label: 'Settings', path: '/settings' }] },
];

test('empty or blank query: every page of the menu, in menu order', () => {
  expect(matchPages(nodes, '').map((m) => m.path)).toEqual(['/search', '/map?view=brain', '/traces', '/settings']);
  expect(matchPages(nodes, '   ').length).toBe(4);
});
