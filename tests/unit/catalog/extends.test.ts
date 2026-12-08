/**
 * Extend (step 4 of docs/design/everything-is-a-plugin.md): a child plugin that is on relabels its base's tab on the
 * same path, gives a base setting a new default, and wraps the base's page module (the chain PluginScene mounts, base
 * first). What the child declares on new paths stays its own. A child that is off changes nothing; a base that is
 * off takes the child with it.
 */
import { expect, test } from 'bun:test';
import { resolveCatalog } from '@/catalog/resolve.ts';
import type { CatalogPlugin, PluginDef } from '@/catalog/types.ts';

const byName = (list: CatalogPlugin[]) => new Map(list.map((plugin) => [plugin.name, plugin]));
const base: PluginDef = {
  name: 'map3d', what: 'points in 3D', tier: 'core', hooks: ['nodeColor'],
  menu: [{ section: 'memory', label: 'Map 3D', path: '/map?view=map3d', order: 30 }],
  pages: [{ path: '/map?view=map3d', mjs: 'map3d.mjs' }],
  config: { spread: { type: 'number', default: 8 } },
};
const heat = {
  def: {
    name: 'heat', what: 'a heat layer', tier: 'extra', extends: 'map3d',
    menu: [{ label: 'Heat map', path: '/map?view=map3d' }, { section: 'memory', label: 'Heat only', path: '/heat' }],
    pages: [{ path: '/map?view=map3d', mjs: 'heat.mjs' }, { path: '/heat', mjs: 'heat-page.mjs' }],
    config: { spread: { type: 'number', default: 20 }, glow: { type: 'boolean', default: true } },
  } satisfies PluginDef,
  manifestEnabled: true,
  surfaces: [],
};

test('a child that is on relabels the base tab, sets a new default, and wraps the base page', () => {
  const list = byName(resolveCatalog({ builtin: [base], installed: [heat] }));
  const map3d = list.get('map3d')!;
  expect(map3d.children).toEqual(['heat']);
  expect(map3d.menu).toEqual([{ section: 'memory', label: 'Heat map', path: '/map?view=map3d', order: 30 }]);
  expect(map3d.config.spread).toMatchObject({ default: 20, value: 20 });
  expect(map3d.pageChains).toEqual([{
    path: '/map?view=map3d', kind: 'scene',
    modules: [{ plugin: 'map3d', url: '/plugins/map3d.mjs' }, { plugin: 'heat', url: '/api/plugins/heat/ui/heat.mjs' }],
  }]);
});

test('what the child adds on new paths stays its own, served from its own folder', () => {
  const child = byName(resolveCatalog({ builtin: [base], installed: [heat] })).get('heat')!;
  expect(child).toMatchObject({ enabled: true, extends: 'map3d', uiFiles: true, source: 'installed' });
  expect(child.menu).toEqual([{ section: 'memory', label: 'Heat only', path: '/heat' }]);
  expect(child.pages).toEqual([{ path: '/heat', mjs: 'heat-page.mjs' }]);
  expect(child.pageChains).toEqual([{ path: '/heat', kind: 'scene', modules: [{ plugin: 'heat', url: '/api/plugins/heat/ui/heat-page.mjs' }] }]);
  expect(child.config.glow.value).toBe(true);
});

test('a saved value still beats the child default', () => {
  const list = byName(resolveCatalog({ builtin: [base], installed: [heat], saved: { map3d: { config: { spread: 5 } } } }));
  expect(list.get('map3d')?.config.spread).toMatchObject({ default: 20, value: 5 });
});

test('a child that is off changes nothing on its base', () => {
  const map3d = byName(resolveCatalog({ builtin: [base], installed: [heat], saved: { heat: { enabled: false } } })).get('map3d')!;
  expect(map3d.children).toEqual([]);
  expect(map3d.menu).toEqual(base.menu!);
  expect(map3d.config.spread).toMatchObject({ default: 8, value: 8 });
  expect(map3d.pageChains[0].modules).toEqual([{ plugin: 'map3d', url: '/plugins/map3d.mjs' }]);
});

test('a base that is off takes the child with it', () => {
  const list = byName(resolveCatalog({ builtin: [base], installed: [heat], saved: { map3d: { enabled: false } } }));
  expect(list.get('heat')).toMatchObject({ enabled: false, why: 'needs map3d, which is off' });
});

test('a grandchild sees what the child already changed: base first, then each child in order', () => {
  const glow = { def: { name: 'glow', what: 'glow', tier: 'extra', extends: 'heat', pages: [{ path: '/heat', mjs: 'glow.mjs' }] } satisfies PluginDef, manifestEnabled: true, surfaces: [] };
  const list = byName(resolveCatalog({ builtin: [base], installed: [glow, heat] }));
  expect(list.get('heat')?.children).toEqual(['glow']);
  expect(list.get('heat')?.pageChains[0].modules.map((m) => m.plugin)).toEqual(['heat', 'glow']);
});

test('a child that extends the old built-in map3d or graph3d extends `views` now, and wraps the page path it names', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { readInstalled } = await import('@/catalog/installed.ts');
  const root = mkdtempSync(join(tmpdir(), 'extends-alias-'));
  try {
    const read = (name: string, extendsName: string) => {
      const dir = join(root, name);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'plugin.json'), JSON.stringify({ name, version: '1.0.0', entry: './index.ts', extends: extendsName, pages: [{ path: '/map?view=map3d', mjs: 'heat.mjs' }] }));
      return readInstalled(dir)!;
    };
    expect(read('heat', 'map3d').def.extends).toBe('views');
    expect(read('halo', 'graph3d').def.extends).toBe('views');
    expect(read('other', 'canvas').def.extends).toBe('canvas');
    const views: PluginDef = { name: 'views', what: 'four views', tier: 'standard', hooks: ['nodeColor'],
      menu: [{ section: 'memory', label: 'Map 3D', path: '/map?view=map3d' }, { section: 'memory', label: 'Graph 3D', path: '/map?view=graph3d' }],
      pages: [{ path: '/map?view=map3d', mjs: 'map3d.mjs' }, { path: '/map?view=graph3d', mjs: 'graph3d.mjs' }] };
    const list = byName(resolveCatalog({ builtin: [], installed: [{ def: views, manifestEnabled: true, surfaces: [] }, read('heat', 'map3d')] }));
    const chains = Object.fromEntries(list.get('views')!.pageChains.map((c) => [c.path, c.modules.map((m) => m.plugin)]));
    expect(chains).toEqual({ '/map?view=map3d': ['views', 'heat'], '/map?view=graph3d': ['views'] });
    expect(list.get('heat')!.enabled).toBe(true);
  } finally { rmSync(root, { recursive: true }); }
});
