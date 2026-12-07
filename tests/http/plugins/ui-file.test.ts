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
import { readCatalog } from '../../../src/catalog/catalog.ts';
import { configureInstalledPlugins } from '../../../src/catalog/installed.ts';
import { PLUGIN_STATE_SETTING, savePluginChoice } from '../../../src/catalog/state.ts';
import { setSetting } from '../../../src/db/index.ts';
import uiFile from '../../../src/routes/plugins/ui-file.ts';
import { pluginDir } from '../../plugins/_fixtures.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-ui-file-'));
const outside = mkdtempSync(join(tmpdir(), 'arra-ui-outside-'));
const dir = pluginDir(tmp, 'heat', {
  description: 'a heat layer on Map 3D', tier: 'extra', extends: 'map3d',
  pages: [{ path: '/map?view=map3d', mjs: 'heat.mjs' }, { path: '/heat', mjs: 'heat-page.mjs' }, { path: '/link', mjs: 'link.mjs' }],
  menu: [{ label: 'Heat map', path: '/map?view=map3d' }, { label: 'Heat', path: '/heat', section: 'memory' }],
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
  const map3d = readCatalog().find((p) => p.name === 'map3d')!;
  expect(map3d.pageChains[0].modules).toEqual([{ plugin: 'map3d', url: '/plugins/map3d.mjs' }, { plugin: 'heat', url: '/api/plugins/heat/ui/heat.mjs' }]);
  expect(map3d.menu?.[0].label).toBe('Heat map');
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
  expect(readCatalog().find((p) => p.name === 'map3d')?.pageChains[0].modules).toHaveLength(1);
  const builtin = await get('/api/plugins/map3d/ui/map3d.mjs');
  expect(builtin.status).toBe(404);
});
