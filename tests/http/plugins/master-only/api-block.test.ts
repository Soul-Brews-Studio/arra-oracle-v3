// The short `api` block of a manifest says masterOnly like an apiRoutes[] entry, and only true or false.
import { afterEach, expect, test } from 'bun:test';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { normalizeUnifiedPluginManifest } from '@/plugins/unified-manifest.ts';
import { createApp } from '@/server.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';
import { MASTER, bearer } from './kit.ts';

let undo = () => {};
afterEach(() => undo());

test('the mark holds', async () => {
  undo = setEnv({ ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_API_TOKEN: undefined, ARRA_API_KEY: undefined, ARRA_ADMIN_LOGINS: undefined });
  const root = tempDir('zz-api-block-');
  pluginDir(root, 'zz-api', { api: { path: '/api/zz-api', methods: ['GET', 'POST'], masterOnly: true } });
  pluginDir(root, 'zz-free', { api: { path: '/api/zz-free' } });
  const app = createApp({ unifiedPlugins: await loadUnifiedPlugins({ dirs: [root] }) });
  const ask = async (path: string, method = 'GET', headers = {}) => (await app.handle(new Request(`http://localhost${path}`, { method, headers }))).status;
  expect([await ask('/api/zz-api'), await ask('/api/zz-api', 'POST'), await ask('/api/zz-api', 'GET', bearer(MASTER)), await ask('/api/zz-free')]).toEqual([401, 401, 200, 200]);
});

test('a mark that is not true or false is an error, not a mark that is dropped', () => {
  const base = { name: 'zz-api', version: '1.0.0', entry: './index.ts' };
  expect(() => normalizeUnifiedPluginManifest({ ...base, api: { path: '/api/zz-api', masterOnly: 'yes' } })).toThrow('masterOnly');
  expect(() => normalizeUnifiedPluginManifest({ ...base, mcpTools: [{ name: 'zz_a', description: 'x', inputSchema: {}, handler: 'a', masterOnly: 'yes' }] })).toThrow('masterOnly');
});
