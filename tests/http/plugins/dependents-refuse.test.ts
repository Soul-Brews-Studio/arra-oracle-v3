/**
 * Switching off or uninstalling a plugin that others on depend on is refused (409) and names them, unless force (#3162):
 * POST /api/plugins/catalog/:name, POST /api/plugins/:name/toggle, POST /api/plugins/uninstall and the MCP tools
 * oracle_plugin_set / oracle_plugin_uninstall that call them.
 */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { configureInstalledPlugins } from '@/catalog/installed.ts';
import { PLUGIN_STATE_SETTING, readPluginState } from '@/catalog/state.ts';
import { setSetting } from '@/db/index.ts';
import catalogSet from '@/routes/plugins/catalog-set.ts';
import toggle from '@/routes/plugins/toggle.ts';
import uninstall from '@/routes/plugins/uninstall.ts';
import { handlePluginSet, handlePluginUninstall } from '@/tools/plugins.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-dependents-'));
const root = join(tmp, 'plugins');
const env = { maw: process.env.MAW_PLUGINS_DIR, dirs: process.env.ARRA_PLUGIN_DIRS };
process.env.MAW_PLUGINS_DIR = root;
process.env.ARRA_PLUGIN_DIRS = root;
const mk = () => {
  rmSync(root, { recursive: true, force: true });
  pluginDir(root, 'lib-x', { description: 'a library' });
  pluginDir(root, 'app-x', { description: 'needs lib-x', depends: ['lib-x'] });
  pluginDir(root, 'idle-x', { description: 'needs lib-x, but is off', depends: ['lib-x'], enabled: false });
};
let reloads = 0;
const runtimeRef = { current: { reload: async () => { reloads += 1; }, mcpTools: [] } };
const app = new Elysia().use(catalogSet.with({ runtimeRef })).use(toggle.with({ runtimeRef })).use(uninstall.with({ runtimeRef }));
const post = async (path: string, body: unknown) => {
  const res = await app.handle(new Request(`http://arra.local${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  return { status: res.status, json: await res.json() as any };
};
const tool = async (call: typeof handlePluginSet, input: unknown) => {
  const res = await call(input);
  return { error: res.isError === true, json: JSON.parse((res.content[0] as { text: string }).text) as any };
};

beforeEach(() => { mk(); setSetting(PLUGIN_STATE_SETTING, null); configureInstalledPlugins([root]); reloads = 0; });
afterAll(() => {
  if (env.maw === undefined) delete process.env.MAW_PLUGINS_DIR; else process.env.MAW_PLUGINS_DIR = env.maw;
  if (env.dirs === undefined) delete process.env.ARRA_PLUGIN_DIRS; else process.env.ARRA_PLUGIN_DIRS = env.dirs;
  setSetting(PLUGIN_STATE_SETTING, null);
  configureInstalledPlugins([]);
  rmSync(tmp, { recursive: true, force: true });
});

test('switching off: refused while a plugin that is on needs it, nothing saved, nothing reloaded', async () => {
  const res = await post('/api/plugins/catalog/lib-x', { enabled: false });
  expect(res.status).toBe(409);
  expect(res.json).toEqual({ error: 'lib-x is needed by app-x: turning it off would degrade it (send force: true to do it anyway)', dependents: ['app-x'] }); // idle-x is off: not named
  expect(readPluginState()).toEqual({});
  expect(reloads).toBe(0);
});

test('switching off with force: goes through, and the dependent is reported as taken along', async () => {
  const res = await post('/api/plugins/catalog/lib-x', { enabled: false, force: true });
  expect(res.status).toBe(200);
  expect(res.json.alsoOff).toEqual(['app-x']);
  expect(readPluginState()['lib-x']).toEqual({ enabled: false });
});

test('force has to be the boolean true', async () => {
  expect((await post('/api/plugins/catalog/lib-x', { enabled: false, force: 'yes' })).status).toBe(409);
});

test('a plugin nobody on depends on switches off freely; so does turning something on', async () => {
  expect((await post('/api/plugins/catalog/app-x', { enabled: false })).status).toBe(200);
  expect((await post('/api/plugins/catalog/lib-x', { enabled: false })).status).toBe(200); // app-x is off now
  expect((await post('/api/plugins/catalog/lib-x', { enabled: true })).status).toBe(200);
});

test('the older toggle route is guarded the same way', async () => {
  const res = await post('/api/plugins/lib-x/toggle', { enabled: false });
  expect(res.status).toBe(409);
  expect(res.json).toMatchObject({ ok: false, dependents: ['app-x'] });
  expect((await post('/api/plugins/lib-x/toggle', { enabled: false, force: true })).status).toBe(200);
});

test('uninstall: refused with the dependents named, the folder stays', async () => {
  const res = await post('/api/plugins/uninstall', { name: 'lib-x' });
  expect(res.status).toBe(409);
  expect(res.json).toEqual({ error: 'lib-x is needed by app-x: uninstalling it would degrade it (send force: true to do it anyway)', dependents: ['app-x'] });
  expect(existsSync(join(root, 'lib-x', 'plugin.json'))).toBe(true);
});

test('uninstall with force moves it to .removed and lists the dependents that are off as orphaned', async () => {
  const res = await post('/api/plugins/uninstall', { name: 'lib-x', force: true });
  expect(res.status).toBe(200);
  expect(res.json.orphaned).toEqual(['idle-x']);
  expect(existsSync(join(root, 'lib-x'))).toBe(false);
  expect(existsSync(join(res.json.movedTo, 'plugin.json'))).toBe(true);
});

test('uninstall of a plugin whose only dependents are off needs no force', async () => {
  expect((await post('/api/plugins/uninstall', { name: 'app-x' })).status).toBe(200);
  const res = await post('/api/plugins/uninstall', { name: 'lib-x' });
  expect(res.status).toBe(200);
  expect(res.json.orphaned).toEqual(['idle-x']);
});

test('the MCP tools say the same, with force in their schema', async () => {
  const off = await tool(handlePluginSet, { name: 'lib-x', enabled: false });
  expect(off.error).toBe(true);
  expect(off.json.dependents).toEqual(['app-x']);
  const gone = await tool(handlePluginUninstall, { name: 'lib-x' });
  expect(gone.error).toBe(true);
  expect(gone.json.dependents).toEqual(['app-x']);
  expect((await tool(handlePluginUninstall, { name: 'lib-x', force: true })).error).toBe(false);
  const { pluginSetToolDef, pluginUninstallToolDef } = await import('@/tools/plugins.ts');
  expect(Object.keys(pluginSetToolDef.inputSchema.properties)).toContain('force');
  expect(Object.keys(pluginUninstallToolDef.inputSchema.properties)).toContain('force');
});
