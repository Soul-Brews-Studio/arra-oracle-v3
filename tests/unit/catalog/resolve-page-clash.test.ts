/**
 * One page path, one plugin (src/catalog/resolve.ts refusePageClashes). Core knowledge (now tiers) took /memory on 2026-12-08 while
 * the installed memory-tiers plugin still declared it: Studio's own route shadowed the plugin's page and a menu save
 * hid the Memory section. Now the later plugin is refused with the reason; the built-in keeps the page.
 */
import { expect, test } from 'bun:test';
import { BUILTIN_PLUGINS } from '@/catalog/builtin.ts';
import { resolveCatalog } from '@/catalog/resolve.ts';
import type { CatalogPlugin, PluginDef } from '@/catalog/types.ts';

const def = (name: string, more: Partial<PluginDef> = {}): PluginDef => ({ name, what: name, tier: 'standard', ...more });
const byName = (list: CatalogPlugin[]) => new Map(list.map((plugin) => [plugin.name, plugin]));
const inst = (d: PluginDef) => ({ def: d, manifestEnabled: true, surfaces: [] as string[] });

test('the built-ins share no page path today', () => {
  expect(resolveCatalog({ builtin: BUILTIN_PLUGINS }).filter((p) => !p.enabled)).toEqual([]);
});

test('an installed plugin that declares a page core serves is refused, saying which plugin has it', () => {
  const tiers = def('memory-tiers', { pages: [{ path: '/memory', bundle: 'm.mjs' }, { path: '/memory/consolidation', bundle: 'm.mjs' }] });
  const all = byName(resolveCatalog({ builtin: BUILTIN_PLUGINS, installed: [inst(tiers)], saved: { 'memory-tiers': { enabled: true } } }));
  expect(all.get('memory-tiers')).toMatchObject({ enabled: false, why: 'page /memory is already served by tiers' });
  expect(all.get('knowledge')?.enabled).toBe(true);
});

test('between two installed plugins the first keeps the page; one that extends the owner is not a clash', () => {
  const a = def('a-page', { pages: [{ path: '/x', mjs: 'a.mjs' }] });
  const b = def('b-page', { pages: [{ path: '/x', mjs: 'b.mjs' }] });
  const ext = def('a-wrap', { extends: 'a-page', pages: [{ path: '/x', mjs: 'w.mjs' }] });
  const all = byName(resolveCatalog({ builtin: [], installed: [inst(a), inst(b), inst(ext)] }));
  expect(all.get('a-page')?.enabled).toBe(true);
  expect(all.get('b-page')).toMatchObject({ enabled: false, why: 'page /x is already served by a-page' });
  expect(all.get('a-wrap')?.enabled).toBe(true);
});
