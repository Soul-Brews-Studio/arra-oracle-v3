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
import { BUILTIN_PLUGINS } from '@/catalog/builtin.ts';
import { configureInstalledPlugins } from '@/catalog/installed.ts';
import { PLUGIN_STATE_SETTING } from '@/catalog/state.ts';
import { setSetting } from '@/db/index.ts';
import { NAV_SETTING, readNav } from '@/menu/nav-store.ts';
import catalogSet from '@/routes/plugins/catalog-set.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-catalog-set-'));
pluginDir(tmp, 'base-x', { description: 'a base', menu: [{ label: 'Base X', path: '/base-x', section: 'workspace' }] });
pluginDir(tmp, 'child-x', { description: 'needs base-x', depends: ['base-x'] });
pluginDir(tmp, 'dial-x', {
  description: 'a plugin with settings',
  configSchema: { type: 'object', properties: {
    spread: { type: 'number', default: 8, minimum: 1, maximum: 40 },
    limit: { type: 'number', default: 5000, minimum: 100, maximum: 20000 },
    spin: { type: 'number', default: 0.0008, minimum: 0, maximum: 0.02 },
    radius: { type: 'number', default: 5, minimum: 1, maximum: 30 },
  } },
});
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

test('off takes the plugin\'s tab out of the header at once; on brings it back (pulse: a page-only built-in, no server parts)', async () => {
  expect(drawn()).toContain('/pulse');
  const off = await post('pulse', { enabled: false });
  expect(off.status).toBe(200);
  expect(off.json).toMatchObject({ ok: true, plugin: { name: 'pulse', enabled: false, why: 'turned off' }, alsoOff: [], reloaded: false });
  expect(off.json.restart).toBeUndefined();
  expect(drawn()).not.toContain('/pulse');
  const editorRow = readNav().rows.flatMap((s) => s.rows).find((r) => r.id === 'pulse:/pulse');
  expect(editorRow?.marks).toContain('off');
  expect((await post('pulse', { enabled: true })).json.plugin.enabled).toBe(true);
  expect(drawn()).toContain('/pulse');
});

test('a required plugin cannot be turned off, and nothing is saved', async () => {
  const res = await post('viz-data', { enabled: false });
  expect(res.status).toBe(400);
  expect(res.json.error).toBe('viz-data is required and cannot be turned off');
  expect((await post('search', { enabled: 'no' })).json.error).toBe('enabled must be true or false');
});

test('an installed plugin turned off takes what needs it along, and its runtime reloads', async () => {
  const refused = await post('base-x', { enabled: false }); // child-x is on and depends on it (#3162): refused unless force
  expect(refused.status).toBe(409);
  expect(refused.json).toMatchObject({ dependents: ['child-x'] });
  const res = await post('base-x', { enabled: false, force: true });
  expect(res.json).toMatchObject({ plugin: { name: 'base-x', enabled: false, source: 'installed' }, alsoOff: ['child-x'], reloaded: true });
  expect(reloads).toBe(1);
  expect(drawn()).not.toContain('/base-x');
  const back = await post('base-x', { enabled: true });
  expect(back.json.alsoOn).toEqual(['child-x']);
});

test('a built-in plugin with server parts says they follow at the next restart', async () => {
  // No shipped non-required built-in has server parts since the sessions plugin split (#3142): add one for the test.
  BUILTIN_PLUGINS.push({ name: 'zz-server-part', what: 'a built-in with a server part', tier: 'standard', extensions: ['zz-server-part'] });
  try {
    const res = await post('zz-server-part', { enabled: false });
    expect(res.json).toMatchObject({ plugin: { enabled: false, restartToApply: true }, restart: 'its routes and jobs follow at the next restart', reloaded: false });
    expect(reloads).toBe(0);
  } finally { BUILTIN_PLUGINS.pop(); }
});

test('settings are checked against the plugin\'s fields; null goes back to the default', async () => {
  const set = await post('dial-x', { config: { spread: 12 } });
  expect(set.json.plugin.config.spread).toMatchObject({ default: 8, value: 12 });
  const high = await post('dial-x', { config: { spread: 99 } });
  expect(high.status).toBe(400);
  expect(high.json.error).toContain('$.spread must be at most 40');
  const unknown = await post('dial-x', { config: { glow: true } });
  expect(unknown.status).toBe(400);
  expect(unknown.json.error).toContain('(settings of dial-x: spread, limit, spin, radius)');
  const wrongType = await post('dial-x', { config: { spread: 'wide' } });
  expect(wrongType.status).toBe(400);
  expect((await post('dial-x', { config: { spread: null } })).json.plugin.config.spread.value).toBe(8);
});

test('reset forgets the switch and the settings; an empty change and an unknown plugin are refused', async () => {
  await post('dial-x', { enabled: false, config: { radius: 9 } });
  const reset = await post('dial-x', { reset: true });
  expect(reset.json.plugin).toMatchObject({ enabled: true, config: { radius: { value: 5 } } });
  const empty = await post('dial-x', {});
  expect(empty.status).toBe(400);
  expect(empty.json.error).toBe('send enabled, config, or reset: true');
  const missing = await post('nope', { enabled: true });
  expect(missing.status).toBe(404);
  expect(missing.json.error).toContain('no plugin named "nope"');
});
