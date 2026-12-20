// ⌘K searches the menu: "tiers" lists the Memory tiers page, and picking it navigates to its path.
import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { SidebarNode } from '@ui-oracle/shared-ui';
import { matchPages } from '../menuMatch';
import { PagesGroup } from '../PagesGroup';

const nodes: SidebarNode[] = [
  { key: 'memory', label: 'Memory', children: [{ key: 'memory/0', label: 'Tiers', path: '/memory' }] },
  { key: 'settings', label: 'Settings', children: [
    { key: 'settings/0', label: 'Memory tiers', path: '/settings/tiers' },
    { key: 'settings/1', label: 'Plugins', path: '/plugins' },
  ] },
];

test('"tiers" lists the Memory tiers page', () => {
  const got = matchPages(nodes, 'tiers');
  expect(got.map((m) => m.path)).toContain('/settings/tiers');
  expect(got.find((m) => m.path === '/settings/tiers')).toMatchObject({ section: 'Settings', label: 'Memory tiers' });
});

test('matches section label and path too; empty query shows nothing', () => {
  expect(matchPages(nodes, 'settings').map((m) => m.path)).toEqual(['/settings/tiers', '/plugins']);
  expect(matchPages(nodes, '/plug').map((m) => m.path)).toEqual(['/plugins']);
  expect(matchPages(nodes, '  ')).toEqual([]);
});

test('picking the row calls navigate with its path', () => {
  const picked: string[] = [];
  const el = PagesGroup({ title: 'Pages', pages: matchPages(nodes, 'tiers'), selected: 0, onPick: (p) => picked.push(p) });
  const rows = (el as any).props.children[1] as any[];
  rows.find((r) => r.key === '/settings/tiers').props.onClick();
  expect(picked).toEqual(['/settings/tiers']);
  expect(renderToStaticMarkup(el as any)).toContain('Settings › Memory tiers');
});
