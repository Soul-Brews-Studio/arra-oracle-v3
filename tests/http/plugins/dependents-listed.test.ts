/** GET /api/plugins and GET /api/plugins/catalog (oracle_plugins) show each plugin's dependencies and dependents (#3162). */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { configureInstalledPlugins } from '@/catalog/installed.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import catalogList from '@/routes/plugins/catalog-list.ts';
import registry from '@/routes/plugins/registry.ts';
import { handlePlugins } from '@/tools/plugins.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-dependents-listed-'));
const env = process.env.ARRA_PLUGIN_DIRS;
process.env.ARRA_PLUGIN_DIRS = tmp;
pluginDir(tmp, 'lib-x', { description: 'a library', version: '26.12.8-alpha.1437' });
pluginDir(tmp, 'app-x', { description: 'an app', depends: ['viz-data', { 'lib-x': '>=26.12.8' }], version: '26.12.8-alpha.1500' });
let runtime: Awaited<ReturnType<typeof loadUnifiedPlugins>>;
beforeAll(async () => { configureInstalledPlugins([tmp]); runtime = await loadUnifiedPlugins({ dirs: [tmp], warn: () => {} }); });
afterAll(() => {
  if (env === undefined) delete process.env.ARRA_PLUGIN_DIRS; else process.env.ARRA_PLUGIN_DIRS = env;
  configureInstalledPlugins([]);
  rmSync(tmp, { recursive: true, force: true });
});

test('GET /api/plugins: each loaded plugin lists depends, its ranges and dependents', async () => {
  const app = new Elysia().use(registry.with({ dir: tmp, registry: runtime.pluginRegistry, runtime }));
  const json = await (await app.handle(new Request('http://arra.local/api/plugins'))).json() as { plugins: any[] };
  const by = Object.fromEntries(json.plugins.map((p) => [p.name, p]));
  expect(by['app-x']).toMatchObject({ status: 'ok', depends: ['viz-data', 'lib-x'], dependRanges: { 'lib-x': '>=26.12.8' }, dependents: [] });
  expect(by['lib-x']).toMatchObject({ depends: [], dependents: ['app-x'] });
  expect(by['lib-x']).not.toHaveProperty('dependRanges');
});

test('GET /api/plugins/catalog: depends, dependRanges and dependents, and the outline says so', async () => {
  const app = new Elysia().use(catalogList);
  const json = await (await app.handle(new Request('http://arra.local/api/plugins/catalog'))).json() as { plugins: any[]; outline: string };
  const by = Object.fromEntries(json.plugins.map((p) => [p.name, p]));
  expect(by['app-x']).toMatchObject({ enabled: true, depends: ['viz-data', 'lib-x'], dependRanges: { 'lib-x': '>=26.12.8' }, dependents: [] });
  expect(by['lib-x'].dependents).toEqual(['app-x']);
  expect(by['viz-data'].dependents).toEqual(['app-x']); // a core built-in is depended on like any other
  expect(json.outline).toContain('app-x [extra] on: an app; needs: viz-data, lib-x >=26.12.8');
  expect(json.outline).toContain('lib-x [extra] on: a library; needed by: app-x');
});

test('oracle_plugins gives the same', async () => {
  const res = await handlePlugins({ name: 'lib-x' });
  expect(JSON.parse((res.content[0] as { text: string }).text).plugin).toMatchObject({ name: 'lib-x', dependents: ['app-x'] });
});
