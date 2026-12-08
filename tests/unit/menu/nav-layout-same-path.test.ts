/**
 * Two plugins declare one path (memory-tiers, turned off, and core knowledge both declare /memory). A tab sent by path
 * binds to the one that is on. Before 2026-12-08 it bound to the first, the off one: the on tab was then marked
 * hidden and the whole Memory section vanished from the header after an oracle_menu_set.
 */
import { expect, test } from 'bun:test';
import { BUILTIN_PLUGINS } from '@/catalog/builtin.ts';
import { navEntries } from '@/catalog/nav-build.ts';
import { resolveCatalog } from '@/catalog/resolve.ts';
import { layoutFromInput } from '@/menu/nav-layout.ts';

const twin = (name: string) => ({ name, what: `twin ${name}`, tier: 'standard' as const, pages: [{ path: '/twin', react: 'Twin' }],
  menu: [{ section: 'workspace' as const, label: 'Twin', path: '/twin', order: 90 }] });
const entries = navEntries(resolveCatalog({ builtin: [...BUILTIN_PLUGINS, twin('twin-off'), twin('twin-on')], saved: { 'twin-off': { enabled: false } } }));

test('the off plugin comes first in the catalog, so a first-match would pick it', () => {
  const both = entries.filter((e) => e.path === '/twin');
  expect(both.map((e) => [e.id, e.on])).toEqual([['twin-off:/twin', false], ['twin-on:/twin', true]]);
});

test('a tab sent by path binds to the plugin that is on, and that tab is not hidden', () => {
  const out = layoutFromInput([{ key: 'workspace', label: 'Workspace', tabs: [{ label: 'Twin', path: '/twin' }] }], entries);
  if ('error' in out) throw new Error(out.error);
  expect(out.layout.sections[0].tabs).toEqual([{ id: 'twin-on:/twin' }]);
  expect(out.layout.hidden).not.toContain('twin-on:/twin');
});
