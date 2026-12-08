/**
 * GET /api/plugins/catalog returns `provides` per plugin and `?provides=` filters on it: an installed embedder plugin
 * is listed and nothing else; an unknown value is an empty list with status 200. The MCP tool answers the same.
 */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { configureInstalledPlugins } from '@/catalog/installed.ts';
import { PLUGIN_STATE_SETTING } from '@/catalog/state.ts';
import { setSetting } from '@/db/index.ts';
import catalogList from '@/routes/plugins/catalog-list.ts';
import { handlePlugins } from '@/tools/plugins.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-catalog-provides-'));
pluginDir(tmp, 'embed-ollama', { description: 'local embeddings', provides: ['embedder'] });
pluginDir(tmp, 'embed-by-key', { description: 'names an embedder block', embedder: { contract: 1, models: [{ name: 'nomic', dimensions: 768 }] } });
pluginDir(tmp, 'notes', { description: 'notes', cliSubcommands: [{ command: 'notes', help: 'h' }] });
const app = new Elysia().use(catalogList);
const get = async (path: string) => {
  const res = await app.handle(new Request(`http://arra.local${path}`));
  return { status: res.status, json: await res.json() as any };
};
const names = (json: { plugins: Array<{ name: string }> }) => json.plugins.map((p) => p.name).sort();

beforeEach(() => { setSetting(PLUGIN_STATE_SETTING, null); configureInstalledPlugins([tmp]); });
afterAll(() => { configureInstalledPlugins([]); rmSync(tmp, { recursive: true }); });

test('every plugin carries provides: built-ins from their pages and API, installed from the manifest', async () => {
  const { json } = await get('/api/plugins/catalog');
  for (const plugin of json.plugins) expect(Array.isArray(plugin.provides)).toBe(true);
  expect(json.plugins.find((p: { name: string }) => p.name === 'embed-ollama').provides).toEqual(['embedder']);
  expect(json.plugins.find((p: { name: string }) => p.name === 'notes').provides).toEqual(['cli']);
  expect(json.plugins.find((p: { name: string }) => p.name === 'memory-tiers').provides).toContain('page');
});

test('?provides=embedder lists the embedder plugins and nothing else', async () => {
  const { status, json } = await get('/api/plugins/catalog?provides=embedder');
  expect(status).toBe(200);
  expect(names(json)).toEqual(['embed-by-key', 'embed-ollama']);
  expect(json.outline.split('\n')).toHaveLength(2);
});

test('an unknown value is an empty list, 200; it combines with ?tier=', async () => {
  const none = await get('/api/plugins/catalog?provides=teleport');
  expect(none.status).toBe(200);
  expect(none.json.plugins).toEqual([]);
  expect(names((await get('/api/plugins/catalog?provides=embedder&tier=core')).json)).toEqual([]);
  expect(names((await get('/api/plugins/catalog?provides=embedder&tier=extra')).json)).toEqual(['embed-by-key', 'embed-ollama']);
});

test('oracle_plugins takes the same filter', async () => {
  const res = await handlePlugins({ provides: 'embedder' });
  expect(names(JSON.parse(res.content[0].text))).toEqual(['embed-by-key', 'embed-ollama']);
  expect(JSON.parse((await handlePlugins({ provides: 'teleport' })).content[0].text).plugins).toEqual([]);
});
