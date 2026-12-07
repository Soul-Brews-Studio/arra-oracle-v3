/**
 * POST /api/plugins/catalog/:name: off takes the plugin's header tabs along at once and the plugins that need it
 * (alsoOff); a required plugin cannot be turned off; settings are checked against the plugin's fields (null = back to
 * the default); reset forgets both. An installed plugin's runtime reloads (reloaded); a built-in one with server
 * parts says they follow at the next restart.
 */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { configureInstalledPlugins } from '../../../src/catalog/installed.ts';
import { PLUGIN_STATE_SETTING } from '../../../src/catalog/state.ts';
import { setSetting } from '../../../src/db/index.ts';
import { NAV_SETTING, readNav } from '../../../src/menu/nav-store.ts';
import catalogSet from '../../../src/routes/plugins/catalog-set.ts';
import { pluginDir } from '../../plugins/_fixtures.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-catalog-set-'));
pluginDir(tmp, 'base-x', { description: 'a base', menu: [{ label: 'Base X', path: '/base-x', section: 'workspace' }] });
pluginDir(tmp, 'child-x', { description: 'needs base-x', depends: ['base-x'] });
let reloads = 0;
const app = new Elysia().use(catalogSet.with({ runtimeRef: { current: { reload: async () => { reloads += 1; } } } }));
const post = async (name: string, body: unknown) => {
  const res = await app.handle(new Request(`http://arra.local/api/plugins/catalog/${name}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  }));
  return { status: res.status, json: await res.json() as any };
};
const drawn = () => readNav().sections.flatMap((s) => s.tabs.map((t) => t.path));

beforeEach(() => {
  setSetting(PLUGIN_STATE_SETTING, null);
  setSetting(NAV_SETTING, null);
  configureInstalledPlugins([tmp]);
  reloads = 0;
});
afterAll(() => { setSetting(PLUGIN_STATE_SETTING, null); configureInstalledPlugins([]); rmSync(tmp, { recursive: true }); });

test('off takes the plugin\'s tab out of the header at once; on brings it back', async () => {
  expect(drawn()).toContain('/map?view=planets');
  const off = await post('planets', { enabled: false });
  expect(off.status).toBe(200);
  expect(off.json).toMatchObject({ ok: true, plugin: { name: 'planets', enabled: false, why: 'turned off' }, alsoOff: [], reloaded: false });
  expect(off.json.restart).toBeUndefined();
  expect(drawn()).not.toContain('/map?view=planets');
  const editorRow = readNav().rows.flatMap((s) => s.rows).find((r) => r.id === 'planets:/map?view=planets');
  expect(editorRow?.marks).toContain('off');
  expect((await post('planets', { enabled: true })).json.plugin.enabled).toBe(true);
  expect(drawn()).toContain('/map?view=planets');
});

test('a required plugin cannot be turned off, and nothing is saved', async () => {
  const res = await post('viz-data', { enabled: false });
  expect(res.status).toBe(400);
  expect(res.json.error).toBe('viz-data is required and cannot be turned off');
  expect((await post('search', { enabled: 'no' })).json.error).toBe('enabled must be true or false');
});

test('an installed plugin turned off takes what needs it along, and its runtime reloads', async () => {
  const res = await post('base-x', { enabled: false });
  expect(res.json).toMatchObject({ plugin: { name: 'base-x', enabled: false, source: 'installed' }, alsoOff: ['child-x'], reloaded: true });
  expect(reloads).toBe(1);
  expect(drawn()).not.toContain('/base-x');
  const back = await post('base-x', { enabled: true });
  expect(back.json.alsoOn).toEqual(['child-x']);
});

test('a built-in plugin with server parts says they follow at the next restart', async () => {
  const res = await post('forum', { enabled: false });
  expect(res.json).toMatchObject({ plugin: { enabled: false, restartToApply: true }, restart: 'its routes and jobs follow at the next restart', reloaded: false });
  expect(reloads).toBe(0);
});

test('settings are checked against the plugin\'s fields; null goes back to the default', async () => {
  const set = await post('map3d', { config: { spread: 12 } });
  expect(set.json.plugin.config.spread).toMatchObject({ default: 8, value: 12 });
  const high = await post('map3d', { config: { spread: 99 } });
  expect(high.status).toBe(400);
  expect(high.json.error).toContain('$.spread must be at most 40');
  const unknown = await post('map3d', { config: { glow: true } });
  expect(unknown.status).toBe(400);
  expect(unknown.json.error).toContain('(settings of map3d: spread, limit, spin)');
  const wrongType = await post('map3d', { config: { spread: 'wide' } });
  expect(wrongType.status).toBe(400);
  expect((await post('map3d', { config: { spread: null } })).json.plugin.config.spread.value).toBe(8);
});

test('reset forgets the switch and the settings; an empty change and an unknown plugin are refused', async () => {
  await post('graph3d', { enabled: false, config: { radius: 9 } });
  const reset = await post('graph3d', { reset: true });
  expect(reset.json.plugin).toMatchObject({ enabled: true, config: { radius: { value: 5 } } });
  const empty = await post('graph3d', {});
  expect(empty.status).toBe(400);
  expect(empty.json.error).toBe('send enabled, config, or reset: true');
  const missing = await post('nope', { enabled: true });
  expect(missing.status).toBe(404);
  expect(missing.json.error).toContain('no plugin named "nope"');
});
