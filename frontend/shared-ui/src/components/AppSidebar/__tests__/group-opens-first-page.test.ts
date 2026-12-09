/** Opening a group shows its first page (Matcho kit rule, PR #141); re-opening the section you are in never moves you. */
import './env';
import { expect, test } from 'bun:test';
import { groupLanding, type SidebarNode } from '../nodes';

const search: SidebarNode = { key: 'search', label: 'Search', children: [
  { key: 'search/0', label: 'Search', path: '/search' },
  { key: 'search/1', label: 'Vector', path: '/vector' },
] };
const nested: SidebarNode = { key: 'tools', label: 'Tools', children: [
  { key: 'tools/a', label: 'Advanced', children: [{ key: 'tools/a/0', label: 'MCP', path: '/tools/mcp' }] },
  { key: 'tools/1', label: 'Storage', path: '/storage' },
] };

test('opening a group from elsewhere lands on its first page', () => {
  expect(groupLanding(search, 'overview/0')).toBe('/search');
  expect(groupLanding(search, null)).toBe('/search');
});

test('a nested group lands on its first child', () => {
  expect(groupLanding(nested, 'overview/0')).toBe('/tools/mcp');
});

test('re-opening the section you are already in does not move you', () => {
  expect(groupLanding(search, 'search/1')).toBeNull();
});

test('a group with no page anywhere has nowhere to land', () => {
  expect(groupLanding({ key: 'x', label: 'X', children: [] }, null)).toBeNull();
});
