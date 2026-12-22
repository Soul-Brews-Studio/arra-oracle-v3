// A closed read answers for the space asked for; a login that names none asks for the default one.
import { afterEach, expect, test } from 'bun:test';
import { wrapFetchChain } from '@/middleware/chain.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { createApp } from '@/server.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';
import { MASTER, bearer } from './kit.ts';

const LOGIN = { 'x-arra-peer-ip': '127.0.0.1', host: 'box.tailnet-name.ts.net:47778', 'x-forwarded-for': '100.64.0.7', 'tailscale-user-login': 'boss@acme.test', 'sec-fetch-site': 'same-origin', 'x-requested-with': 'arra-studio' };
let undo = () => {};
afterEach(() => undo());

test('which space a closed read is answered for', async () => {
  undo = setEnv({ ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_ADMIN_LOGINS: 'boss@acme.test', ARRA_API_TOKEN: undefined, ARRA_API_KEY: undefined, ORACLE_TENANT_TOKENS: 'vault-a=made-up-a', ORACLE_TENANT_API_KEYS: undefined, ORACLE_PRIVATE_SPACES: 'vault-a' });
  const root = tempDir('zz-one-space-');
  pluginDir(root, 'memory-tiers', { host: { needs: ['tenant'] }, apiRoutes: [{ path: '/api/memory/stats', handler: 'stats' }] }, "export const stats = (ctx) => ({ ok: true, body: `${ctx.host.tenant.current() ?? 'every space'}, header ${ctx.request?.headers.get('x-oracle-tenant') ?? 'none'}` });\n");
  pluginDir(root, 'zz-asks', { depends: ['memory-tiers'], host: { needs: ['plugins'] }, apiRoutes: [{ path: '/api/zz-asks', handler: 'go' }] }, "export const go = async (ctx) => ({ ok: true, body: (await ctx.host.plugins.call('memory-tiers', 'stats')).body });\n");
  const app = createApp({ unifiedPlugins: await loadUnifiedPlugins({ dirs: [root] }) });
  const through = wrapFetchChain((request) => app.fetch(request));
  const ask = async (headers: Record<string, string>, path = '/api/memory/stats') => (await through(new Request(`http://localhost${path.replace('/api/', '/api/v1/')}`, { headers }))).text();
  expect(await ask(LOGIN)).toContain('default, header default');
  expect(await ask(LOGIN, '/api/zz-asks')).toContain('default, header none');
  expect(await ask(bearer(MASTER))).toContain('every space, header none');
  expect(await ask(bearer(MASTER), '/api/zz-asks')).toContain('every space');
  expect(await ask({ ...LOGIN, 'x-oracle-tenant': 'vault-a' })).toContain('tenant token required');
  expect(await ask({ ...LOGIN, 'x-oracle-tenant': 'vault-a', 'x-oracle-tenant-token': 'made-up-a' })).toContain('vault-a, header vault-a');
});
