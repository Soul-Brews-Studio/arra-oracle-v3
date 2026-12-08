/**
 * resolveCatalog: every built-in is on by default, the required ones cannot be turned off (decision 3 of
 * docs/design/everything-is-a-plugin.md), an off plugin takes the plugins that need it along, a cycle and an extension
 * that is off by env say why, settings show the saved value else the default, and a same-name installed plugin merges
 * into the built-in instead of becoming a second one.
 */
import { expect, test } from 'bun:test';
import { BUILTIN_PLUGINS } from '@/catalog/builtin.ts';
import { resolveCatalog } from '@/catalog/resolve.ts';
import type { CatalogPlugin, PluginDef } from '@/catalog/types.ts';

const def = (name: string, more: Partial<PluginDef> = {}): PluginDef => ({ name, what: name, tier: 'standard', ...more });
const byName = (list: CatalogPlugin[]) => new Map(list.map((plugin) => [plugin.name, plugin]));

test('the required plugins are the five the Studio cannot run without', () => {
  expect(BUILTIN_PLUGINS.filter((p) => p.required).map((p) => p.name).sort()).toEqual(['admin', 'dashboard', 'knowledge', 'search', 'viz-data']);
  expect(BUILTIN_PLUGINS.filter((p) => p.required).every((p) => p.tier === 'core')).toBe(true);
});

test('every built-in is on by default; saving a required one off changes nothing, any other goes off', () => {
  expect(resolveCatalog({ builtin: BUILTIN_PLUGINS }).filter((p) => !p.enabled)).toEqual([]);
  const all = byName(resolveCatalog({ builtin: BUILTIN_PLUGINS, saved: { search: { enabled: false }, 'memory-tiers': { enabled: false } } }));
  expect(all.get('search')).toMatchObject({ enabled: true, required: true, why: 'required: cannot be turned off' });
  expect(all.get('memory-tiers')).toMatchObject({ enabled: false, why: 'turned off' });
  expect([...all.values()].filter((p) => !p.enabled).map((p) => p.name)).toEqual(['memory-tiers']);
});

test('an off plugin takes the plugins that need it along, and each one says which', () => {
  const list = byName(resolveCatalog({
    builtin: [def('top', { depends: ['mid'] }), def('mid', { depends: ['base'] }), def('base'), def('lost', { depends: ['ghost'] })],
    saved: { base: { enabled: false } },
  }));
  expect(list.get('base')).toMatchObject({ enabled: false, why: 'turned off' });
  expect(list.get('mid')).toMatchObject({ enabled: false, why: 'needs base, which is off' });
  expect(list.get('top')).toMatchObject({ enabled: false, why: 'needs mid, which is off' });
  expect(list.get('lost')).toMatchObject({ enabled: false, why: 'needs ghost, which is missing' });
});

test('plugins in a dependency cycle are off; the rest are not', () => {
  const list = byName(resolveCatalog({ builtin: [def('a', { depends: ['b'] }), def('b', { depends: ['a'] }), def('c')] }));
  expect(list.get('a')).toMatchObject({ enabled: false, why: 'dependency cycle' });
  expect(list.get('b')).toMatchObject({ enabled: false, why: 'dependency cycle' });
  expect(list.get('c')?.enabled).toBe(true);
});

test('an extension off by env turns its plugin off; a required plugin stays on and says why', () => {
  const list = byName(resolveCatalog({
    builtin: [def('feedish', { extensions: ['feed'] }), def('core1', { tier: 'core', required: true, extensions: ['vector'] }), def('plain')],
    extensionOff: (ext) => `extension ${ext} is off: ORACLE_DISABLE_EXTENSION`,
  }));
  expect(list.get('feedish')).toMatchObject({ enabled: false, why: 'extension feed is off: ORACLE_DISABLE_EXTENSION', restartToApply: true });
  expect(list.get('core1')).toMatchObject({ enabled: true, why: 'extension vector is off: ORACLE_DISABLE_EXTENSION' });
  expect(list.get('plain')).toMatchObject({ enabled: true, restartToApply: false });
});

test('a setting shows the saved value, else its default, with the limits the form needs', () => {
  const dial = def('dial', { config: {
    spread: { type: 'number', default: 8, minimum: 1, maximum: 40, description: 'how far apart the points sit' },
    limit: { type: 'number', default: 5000, minimum: 100, maximum: 20000 },
  } });
  const list = byName(resolveCatalog({ builtin: [...BUILTIN_PLUGINS, dial], saved: { dial: { config: { spread: 12 } } } }));
  expect(list.get('dial')?.config.spread).toMatchObject({ type: 'number', default: 8, value: 12, minimum: 1, maximum: 40 });
  expect(list.get('dial')?.config.limit.value).toBe(5000);
  expect(list.get('memory-tiers')?.config).toEqual({});
});

test('an installed plugin.json that says enabled: false is off until someone turns it on', () => {
  const installed = [{ def: def('relic', { tier: 'extra' }), manifestEnabled: false, surfaces: ['cliSubcommands'] }];
  expect(byName(resolveCatalog({ builtin: [], installed })).get('relic')).toMatchObject({ enabled: false, why: 'off in its plugin.json', source: 'installed' });
  expect(byName(resolveCatalog({ builtin: [], installed, saved: { relic: { enabled: true } } })).get('relic')?.enabled).toBe(true);
});

test('same name, built-in and installed, is one plugin: the build keeps its tab and page, the manifest adds its server half', () => {
  const dig = BUILTIN_PLUGINS.find((p) => p.name === 'oracle-dig')!;
  const installed = [{ def: def('oracle-dig', { tier: 'extra', menu: [{ label: 'Dig', path: '/oracle-dig' }] }), version: '1.2.0', manifestEnabled: true, surfaces: ['mcpTools', 'menu'] }];
  const list = resolveCatalog({ builtin: BUILTIN_PLUGINS, installed });
  expect(list.filter((p) => p.name === 'oracle-dig')).toHaveLength(1);
  const merged = byName(list).get('oracle-dig')!;
  expect(merged).toMatchObject({ source: 'builtin+installed', version: '1.2.0', tier: dig.tier, surfaces: ['mcpTools', 'menu'], uiFiles: false });
  expect(merged.menu).toEqual(dig.menu!);
  expect(merged.pages).toEqual(dig.pages!);
});

test('a manifest menu entry that names a section moves the built-in tab', () => {
  const installed = [{ def: def('oracle-dig', { menu: [{ section: 'hub', label: 'Dig', path: '/oracle-dig' }] }), manifestEnabled: true, surfaces: [] }];
  const merged = byName(resolveCatalog({ builtin: BUILTIN_PLUGINS, installed })).get('oracle-dig')!;
  expect(merged.menu).toEqual([{ section: 'hub', label: 'Dig', path: '/oracle-dig' }]);
});

test('a plugin whose only page is a bundle serves its UI files (/api/plugins/:name/ui/:file), like one with a .mjs page (#3136)', () => {
  const installed = (pages: PluginDef['pages']) => [{ def: def('bundled', { pages }), manifestEnabled: true, surfaces: ['page'] }];
  const get = (pages: PluginDef['pages']) => byName(resolveCatalog({ builtin: [], installed: installed(pages) })).get('bundled')!;
  expect(get([{ path: '/b', bundle: 'b.page.mjs', css: 'b.page.css' }]).uiFiles).toBe(true);
  expect(get([{ path: '/b', mjs: 'b.mjs' }]).uiFiles).toBe(true);
  expect(get([{ path: '/b', react: 'B' }]).uiFiles).toBe(false); // a built-in React page has no file of its own
});
