/**
 * #3154: a plugin with a Studio page, dropped into / updated in / removed from the plugin dir while the server runs.
 * The plugin watcher fires the same reload that makes its routes and MCP tools answer; the catalog (page files, menu,
 * page chains) must follow on that signal, not at the next restart. Wired like src/server.ts: wireCatalog, the loader,
 * watchPluginManifests, swapUnifiedRuntimeWithLifecycle. A page file is asked for before each change (the header asks
 * on every load, which is what keeps a scan warm).
 */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { cpSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { wireCatalog } from '@/catalog/boot.ts';
import { configureInstalledPlugins } from '@/catalog/installed.ts';
import { PLUGIN_STATE_SETTING } from '@/catalog/state.ts';
import { setSetting } from '@/db/index.ts';
import { createUnifiedRuntimeRef } from '@/plugins/runtime-routes.ts';
import { swapUnifiedRuntimeWithLifecycle } from '@/plugins/runtime-reload.ts';
import { setUnifiedPluginSwitch, setUnifiedRescanListener } from '@/plugins/unified-discovery.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { watchPluginManifests, type PluginWatchFn } from '@/plugins/watcher.ts';
import { createRoutes as createMenuRoutes } from '@/routes/menu/routes.gen.ts';
import { menuItemsFromUnifiedPlugins } from '@/routes/menu/unified-plugin-menu.ts';
import uiFile from '@/routes/plugins/ui-file.ts';

const root = mkdtempSync(join(tmpdir(), 'arra-hot-page-'));
const plugins = join(root, 'plugins');
const staging = join(root, 'staging');
mkdirSync(plugins);
const ui = new Elysia().use(uiFile);
const menu = createMenuRoutes();
// the older GET /api/menu, wired as src/server.ts wires it: plugin tabs from the live runtime
const legacy = createMenuRoutes({ pluginItems: () => menuItemsFromUnifiedPlugins(ref.current.menu) });
const ref = createUnifiedRuntimeRef(await loadUnifiedPlugins({ dirs: [plugins] }));
const lifecycle = { servers: { started: 0, stop: async () => undefined } };
let emit: Parameters<PluginWatchFn>[2] | undefined;
let reloads = 0;
let watcher: ReturnType<typeof watchPluginManifests>;

const manifest = (version: string, mjs: string, label: string) => ({
  name: 'hot', version, entry: './index.ts', description: 'a page that arrives while the server runs',
  pages: [{ path: '/hot', mjs }], menu: [{ label, path: '/hot', section: 'tools' }],
});
/** Build a plugin folder outside the plugin dir, so that putting it in is one copy, as `maw plugin install` does. */
function stage(version: string, mjs: string, label: string, source: string): string {
  const dir = join(staging, `${version}-${mjs}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.ts'), 'export default () => ({ ok: true });\n');
  writeFileSync(join(dir, mjs), source);
  writeFileSync(join(dir, 'plugin.json'), JSON.stringify(manifest(version, mjs, label)));
  return dir;
}
async function changed(filename: string): Promise<void> {
  const before = reloads;
  emit!('rename', filename);
  const deadline = Date.now() + 2000;
  while (reloads === before) { if (Date.now() > deadline) throw new Error('no reload'); await Bun.sleep(5); }
}
const legacyPaths = async (): Promise<string[]> => ((await (await legacy.handle(new Request('http://arra.local/api/menu'))).json()) as { items: Array<{ path: string }> }).items.map((item) => item.path);
const page = (file: string) => ui.handle(new Request(`http://arra.local/api/plugins/hot/ui/${file}`));
const tabs = async (): Promise<string[]> => {
  const res = await menu.handle(new Request('http://arra.local/api/menu/nav'));
  return ((await res.json()) as { sections: Array<{ tabs: Array<{ path: string }> }> }).sections.flatMap((s) => s.tabs.map((tab) => tab.path));
};

beforeAll(() => {
  setSetting(PLUGIN_STATE_SETTING, null);
  wireCatalog([plugins]);
  const watch: PluginWatchFn = (_path, _options, listener) => { emit = listener; return { close: () => undefined }; };
  watcher = watchPluginManifests({
    dirs: [plugins], debounceMs: 1, watch,
    onReload: async (next) => { await swapUnifiedRuntimeWithLifecycle(ref, lifecycle, next, { startServers: async () => ({ started: 0, stop: async () => undefined }) }); reloads += 1; },
  });
});
afterAll(() => {
  watcher.close();
  setUnifiedPluginSwitch(null);
  setUnifiedRescanListener(null);
  configureInstalledPlugins([]);
  rmSync(root, { recursive: true, force: true });
});

test('install: after the reload the page file is served and the menu lists the tab', async () => {
  expect((await page('hot.mjs')).status).toBe(404); // asked before the plugin is there
  expect(await tabs()).not.toContain('/hot');
  expect(await legacyPaths()).not.toContain('/hot');
  cpSync(stage('1.0.0', 'hot.mjs', 'Hot', 'export const v = 1;\n'), join(plugins, 'hot'), { recursive: true });
  await changed('hot/plugin.json');
  const res = await page('hot.mjs');
  expect(res.status).toBe(200);
  expect(await res.text()).toBe('export const v = 1;\n');
  expect(await tabs()).toContain('/hot');
  expect(await legacyPaths()).toContain('/hot');
});

test('update: the new file is served, the old one is gone, the tab keeps up', async () => {
  expect((await page('hot.mjs')).status).toBe(200); // warm
  cpSync(stage('1.1.0', 'hot2.mjs', 'Hotter', 'export const v = 2;\n'), join(plugins, 'hot'), { recursive: true });
  rmSync(join(plugins, 'hot', 'hot.mjs'));
  await changed('hot/plugin.json');
  const fresh = await page('hot2.mjs');
  expect(fresh.status).toBe(200);
  expect(await fresh.text()).toBe('export const v = 2;\n');
  expect((await page('hot.mjs')).status).toBe(404);
  const res = await menu.handle(new Request('http://arra.local/api/menu/nav'));
  expect(JSON.stringify(await res.json())).toContain('Hotter');
});

test('uninstall: the page file and the tab are gone after the reload', async () => {
  expect((await page('hot2.mjs')).status).toBe(200); // warm
  mkdirSync(join(plugins, '.removed'));
  renameSync(join(plugins, 'hot'), join(plugins, '.removed', 'hot-1'));
  await changed('hot/plugin.json');
  expect((await page('hot2.mjs')).status).toBe(404);
  expect(await tabs()).not.toContain('/hot');
  expect(await legacyPaths()).not.toContain('/hot');
});
