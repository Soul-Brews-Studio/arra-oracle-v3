/**
 * GET /api/plugins/catalog: every plugin with its tier, switch and why, tabs, pages and settings; `?name=` for one
 * (an unknown name is a 404 that lists the names), `?tier=` to filter. Installed plugins are read from the plugin
 * dirs, the ones that are off included, so they can be turned back on.
 */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { BUILTIN_PLUGINS } from '../../../src/catalog/builtin.ts';
import { configureInstalledPlugins } from '../../../src/catalog/installed.ts';
import { PLUGIN_STATE_SETTING } from '../../../src/catalog/state.ts';
import { setSetting } from '../../../src/db/index.ts';
import catalogList from '../../../src/routes/plugins/catalog-list.ts';
import { pluginDir } from '../../plugins/_fixtures.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-catalog-list-'));
pluginDir(tmp, 'relic', { description: 'session history', enabled: false });
pluginDir(tmp, 'solar', {
  description: 'solar panels', tier: 'extra',
  menu: [{ label: 'Solar', path: '/solar', section: 'workspace', order: 90 }],
  configSchema: { type: 'object', properties: { site: { type: 'string', description: 'which site' }, panels: { type: 'integer', minimum: 1 } } },
  config: { site: 'home', panels: 12 },
});
const app = new Elysia().use(catalogList);
const get = async (path: string) => {
  const res = await app.handle(new Request(`http://arra.local${path}`));
  return { status: res.status, json: await res.json() as any };
};

beforeEach(() => { setSetting(PLUGIN_STATE_SETTING, null); configureInstalledPlugins([tmp]); });
afterAll(() => { configureInstalledPlugins([]); rmSync(tmp, { recursive: true }); });

test('lists every built-in and installed plugin, with counts and a one-line-per-plugin outline', async () => {
  const { status, json } = await get('/api/plugins/catalog');
  expect(status).toBe(200);
  const names: string[] = json.plugins.map((p: { name: string }) => p.name);
  for (const plugin of BUILTIN_PLUGINS) expect(names).toContain(plugin.name);
  expect(names).toContain('relic');
  expect(names).toContain('solar');
  const tierCount = (tier: string) => BUILTIN_PLUGINS.filter((p) => p.tier === tier).length;
  expect(json.counts).toEqual({ core: tierCount('core'), standard: tierCount('standard'), extra: 2, on: names.length - 1, off: 1 });
  expect(json.outline.split('\n')).toHaveLength(names.length);
  expect(json.outline).toContain('relic [extra] off (off in its plugin.json)');
});

test('an installed plugin.json gives its tabs, its settings from configSchema with config as the values, and its surfaces', async () => {
  const { json } = await get('/api/plugins/catalog?name=solar');
  expect(json.plugin).toMatchObject({
    name: 'solar', tier: 'extra', source: 'installed', version: '1.0.0', enabled: true,
    menu: [{ section: 'workspace', label: 'Solar', path: '/solar', order: 90 }],
    config: { site: { type: 'string', default: 'home', value: 'home', description: 'which site' }, panels: { type: 'number', minimum: 1, value: 12 } },
  });
  expect(json.plugin.surfaces).toContain('menu');
  expect(json.outline).toBe('solar [extra] on: solar panels; tabs: Solar /solar; settings: site="home", panels=12');
});

test('?tier= keeps one tier; an unknown name is a 404 that lists the names', async () => {
  const core = await get('/api/plugins/catalog?tier=core');
  expect(core.json.plugins.every((p: { tier: string }) => p.tier === 'core')).toBe(true);
  expect(core.json.plugins.map((p: { name: string }) => p.name)).toContain('viz-data');
  const missing = await get('/api/plugins/catalog?name=nope');
  expect(missing.status).toBe(404);
  expect(missing.json.error).toBe('no plugin named "nope"');
  expect(missing.json.names).toContain('map3d');
  expect((await get('/api/plugins/catalog?tier=gold')).status).toBe(422);
});

test('the built-in visualization plugins: one data plugin, four views that need it', async () => {
  const { json } = await get('/api/plugins/catalog?tier=core');
  const byName = new Map(json.plugins.map((p: { name: string }) => [p.name, p]));
  expect(byName.get('viz-data')).toMatchObject({ required: true, api: ['/api/map', '/api/map3d', '/api/graph'] });
  for (const view of ['map', 'planets', 'map3d', 'graph3d']) expect(byName.get(view)).toMatchObject({ depends: ['viz-data'], enabled: true });
  expect(byName.get('map3d')).toMatchObject({ hooks: ['nodeColor'], pageChains: [{ path: '/map?view=map3d', modules: [{ plugin: 'map3d', url: '/plugins/map3d.mjs' }] }] });
});
