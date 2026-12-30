/**
 * POST /api/plugins/catalog-switch: many plugins on or off in one call. Same rules as one switch (catalog-set):
 * required plugins are skipped when turning off; a plugin others need goes off when its dependents are in the same
 * call (second pass), is refused when they are not; the installed runtime reloads once.
 */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { readCatalog } from '@/catalog/catalog.ts';
import { configureInstalledPlugins } from '@/catalog/installed.ts';
import { PLUGIN_STATE_SETTING } from '@/catalog/state.ts';
import { setSetting } from '@/db/index.ts';
import { NAV_SETTING } from '@/menu/nav-store.ts';
import catalogSwitch from '@/routes/plugins/catalog-switch.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-catalog-switch-'));
pluginDir(tmp, 'base-x', { description: 'a base' });
pluginDir(tmp, 'child-x', { description: 'needs base-x', depends: ['base-x'] });
let reloads = 0;
const app = new Elysia().use(catalogSwitch.with({ runtimeRef: { current: { reload: async () => { reloads += 1; } } } }));
const post = async (body: unknown) => {
  const res = await app.handle(new Request('http://arra.local/api/plugins/catalog-switch', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  }));
  return { status: res.status, json: await res.json() as any };
};
const on = (name: string) => readCatalog().find((p) => p.name === name)!.enabled;

beforeEach(() => {
  setSetting(PLUGIN_STATE_SETTING, null);
  setSetting(NAV_SETTING, null);
  configureInstalledPlugins([tmp]);
  reloads = 0;
});
afterAll(() => { setSetting(PLUGIN_STATE_SETTING, null); configureInstalledPlugins([]); rmSync(tmp, { recursive: true }); });

test('all off except some: required ones are skipped, the kept ones stay on, the rest go off', async () => {
  await post({ enabled: true, names: ['base-x', 'child-x'] });
  const res = await post({ enabled: false, all: true, except: ['base-x'] });
  expect(res.status).toBe(200);
  expect(res.json.ok).toBe(true);
  const skipped = res.json.skipped.map((s: { name: string }) => s.name);
  for (const required of readCatalog().filter((p) => p.required)) {
    expect(skipped).toContain(required.name);
    expect(on(required.name)).toBe(true);
  }
  expect(on('base-x')).toBe(true);
  expect(on('child-x')).toBe(false);
  expect(readCatalog().filter((p) => !p.required && p.name !== 'base-x').every((p) => !p.enabled)).toBe(true);
  expect(res.json.refused).toEqual([]);
});

test('a base and its dependent off in one call: both go off, whatever the order', async () => {
  await post({ enabled: true, names: ['base-x', 'child-x'] });
  reloads = 0;
  const res = await post({ enabled: false, names: ['base-x', 'child-x'] });
  expect(res.json.changed.sort()).toEqual(['base-x', 'child-x']);
  expect(res.json.refused).toEqual([]);
  expect(res.json.reloaded).toBe(true);
  expect(reloads).toBe(1);
});

test('a base whose dependent stays on is refused, naming the dependent; nothing else is touched', async () => {
  await post({ enabled: true, names: ['base-x', 'child-x'] });
  const res = await post({ enabled: false, names: ['base-x'] });
  expect(res.json.changed).toEqual([]);
  expect(res.json.refused[0]).toMatchObject({ name: 'base-x', dependents: ['child-x'] });
  expect(on('base-x')).toBe(true);
});

test('already in that state is unchanged; built-in only changes do not reload', async () => {
  await post({ enabled: false, names: ['pulse'] });
  const res = await post({ enabled: true, names: ['search', 'pulse'] });
  expect(res.json.unchanged).toEqual(['search']);
  expect(res.json.changed).toEqual(['pulse']);
  expect(res.json.reloaded).toBe(false);
  expect(reloads).toBe(0);
});

test('bad input is refused and saves nothing', async () => {
  expect((await post({ names: ['pulse'] })).status).toBe(400);
  expect((await post({ enabled: false })).status).toBe(400);
  expect((await post({ enabled: false, all: true, names: ['pulse'] })).status).toBe(400);
  const unknown = await post({ enabled: false, names: ['no-such-plugin'] });
  expect(unknown.status).toBe(404);
  expect(unknown.json.error).toContain('no-such-plugin');
});
