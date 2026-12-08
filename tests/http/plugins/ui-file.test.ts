/**
 * GET /api/plugins/:name/ui/:file (decision 1 of docs/design/everything-is-a-plugin.md: browser code from local plugin
 * dirs only). Served: a file the manifest names in pages[].mjs, or a wrapper it adds to its base's page, inside its
 * own folder, while the plugin is on. Refused: any other file, a name with a folder or a dot in front, a symlink out of
 * the folder, a plugin that is off, and built-in plugins (their modules ship in the Studio build).
 */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { readCatalog } from '@/catalog/catalog.ts';
import { configureInstalledPlugins } from '@/catalog/installed.ts';
import { PLUGIN_STATE_SETTING, savePluginChoice } from '@/catalog/state.ts';
import { setSetting } from '@/db/index.ts';
import uiFile from '@/routes/plugins/ui-file.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-ui-file-'));
const outside = mkdtempSync(join(tmpdir(), 'arra-ui-outside-'));
// the base a child wraps: an installed scene plugin (the built-in map3d used to be the sample; it is a page of `views` now)
const baseDir = pluginDir(tmp, 'scene-base', {
  description: 'a scene', tier: 'extra',
  pages: [{ path: '/map?view=scene', mjs: 'scene.mjs' }],
  menu: [{ section: 'memory', label: 'Scene', path: '/map?view=scene', order: 30 }],
});
writeFileSync(join(baseDir, 'scene.mjs'), 'export default { name: "scene", mount: () => ({}) };\n');
const dir = pluginDir(tmp, 'heat', {
  description: 'a heat layer on the scene', tier: 'extra', extends: 'scene-base',
  pages: [{ path: '/map?view=scene', mjs: 'heat.mjs' }, { path: '/heat', mjs: 'heat-page.mjs' }, { path: '/link', mjs: 'link.mjs' }],
  menu: [{ label: 'Heat map', path: '/map?view=scene' }, { label: 'Heat', path: '/heat', section: 'memory' }],
});
writeFileSync(join(dir, 'heat.mjs'), 'export default { name: "heat", mount: (ctx, next) => next(ctx) };\n');
writeFileSync(join(dir, 'heat-page.mjs'), 'export default { name: "heat-page", mount: () => ({}) };\n');
writeFileSync(join(dir, 'secret.mjs'), 'export const secret = 1;\n');
writeFileSync(join(outside, 'stolen.mjs'), 'export const stolen = 1;\n');
symlinkSync(join(outside, 'stolen.mjs'), join(dir, 'link.mjs'));

const app = new Elysia().use(uiFile);
const get = (path: string) => app.handle(new Request(`http://arra.local${path}`));

beforeEach(() => { setSetting(PLUGIN_STATE_SETTING, null); configureInstalledPlugins([tmp]); });
afterAll(() => {
  setSetting(PLUGIN_STATE_SETTING, null);
  configureInstalledPlugins([]);
  rmSync(tmp, { recursive: true });
  rmSync(outside, { recursive: true });
});

test('the wrapper a child adds to its base page is chained after the base module and served from the child folder', async () => {
  const base = readCatalog().find((p) => p.name === 'scene-base')!;
  expect(base.pageChains[0].modules).toEqual([{ plugin: 'scene-base', url: '/api/plugins/scene-base/ui/scene.mjs' }, { plugin: 'heat', url: '/api/plugins/heat/ui/heat.mjs' }]);
  expect(base.menu?.[0].label).toBe('Heat map');
  const res = await get('/api/plugins/heat/ui/heat.mjs');
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
  expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  expect(await res.text()).toContain('next(ctx)');
});

test('a page module of its own is served too', async () => {
  const res = await get('/api/plugins/heat/ui/heat-page.mjs');
  expect(res.status).toBe(200);
  expect(await res.text()).toContain('heat-page');
});

test('a file the manifest does not name is not served, nor is a name with a folder or a leading dot', async () => {
  const unnamed = await get('/api/plugins/heat/ui/secret.mjs');
  expect(unnamed.status).toBe(404);
  expect((await unnamed.json() as { error: string }).error).toBe('the plugin does not name that file in pages[].mjs or ui[]');
  // .json is an asset type since the WASM slot (2026-12-07), so the manifest is refused as unnamed (404), not by type
  expect((await get('/api/plugins/heat/ui/plugin.json')).status).toBe(404);
  expect((await get('/api/plugins/heat/ui/.heat.mjs')).status).toBe(400);
  expect([400, 404]).toContain((await get('/api/plugins/heat/ui/..%2Fplugin.json')).status);
});

test('a symlink out of the plugin folder is refused', async () => {
  const res = await get('/api/plugins/heat/ui/link.mjs');
  expect(res.status).toBe(404);
  expect(await res.text()).not.toContain('stolen');
});

test('nothing is served while the plugin is off, and built-in plugins serve no files here', async () => {
  savePluginChoice('heat', { enabled: false });
  const off = await get('/api/plugins/heat/ui/heat.mjs');
  expect(off.status).toBe(404);
  expect((await off.json() as { error: string }).error).toBe('plugin heat is off');
  expect(readCatalog().find((p) => p.name === 'scene-base')?.pageChains[0].modules).toHaveLength(1);
  const builtin = await get('/api/plugins/memory-tiers/ui/memory.mjs');
  expect(builtin.status).toBe(404);
});
