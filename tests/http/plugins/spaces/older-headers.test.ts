// A plugin that reads X-Tenant-ID or X-Org-Id itself sees the space core checked there too, in its normal form.
import { afterEach, expect, test } from 'bun:test';
import { wrapFetchChain } from '@/middleware/chain.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { createApp } from '@/server.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';

let undo = () => {};
afterEach(() => undo());

test('one space in every header that was sent', async () => {
  undo = setEnv({ ORACLE_TENANT_TOKENS: undefined, ORACLE_TENANT_API_KEYS: undefined, ORACLE_PRIVATE_SPACES: undefined, ORACLE_MCP_HTTP_TOKEN: undefined, ARRA_API_TOKEN: undefined, ARRA_API_KEY: undefined });
  const root = tempDir('zz-older-');
  pluginDir(root, 'zz-older', { apiRoutes: [{ path: '/api/zz-older', handler: 'say' }] }, "export const say = (ctx) => ({ ok: true, body: ['x-oracle-tenant', 'x-tenant-id', 'x-org-id'].map((name) => ctx.request.headers.get(name)) });\n");
  const app = createApp({ unifiedPlugins: await loadUnifiedPlugins({ dirs: [root] }) });
  const through = wrapFetchChain((request) => app.fetch(request));
  const seen = async (headers: Record<string, string>) => (await through(new Request('http://localhost/api/v1/zz-older', { headers }))).json();
  expect(JSON.stringify(await seen({ 'x-oracle-tenant': 'blue', 'x-tenant-id': ' BLUE ' }))).toContain('["blue","blue",null]');
  expect(JSON.stringify(await seen({ 'x-org-id': 'Blue' }))).toContain('["blue",null,"blue"]');
  expect(JSON.stringify(await seen({}))).toContain('[null,null,null]');
});
