// The stored findings by an admin login: from oracle-dig 1.1.1 on; else they take the master token. The version is the one the loaded plugin.json says.
import { afterEach, expect, test } from 'bun:test';
import { loginMayRead } from '@/plugins/master-only.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { createApp } from '@/server.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';
import { MASTER, bearer } from './kit.ts';

const PATH = '/api/plugins/oracle-dig';
const LOGIN = { 'x-arra-peer-ip': '127.0.0.1', host: 'box.tailnet-name.ts.net:47778', 'x-forwarded-for': '100.64.0.7', 'tailscale-user-login': 'boss@acme.test', 'sec-fetch-site': 'same-origin', 'x-requested-with': 'arra-studio' };
let undo = () => {};
afterEach(() => undo());

async function start(version: string) {
  undo = setEnv({ ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_ADMIN_LOGINS: 'boss@acme.test', ARRA_API_TOKEN: undefined, ARRA_API_KEY: undefined, ORACLE_TENANT_TOKENS: undefined, ORACLE_PRIVATE_SPACES: 'vault-a' });
  const root = tempDir('zz-dig-');
  pluginDir(root, 'oracle-dig', { version, apiRoutes: [{ path: PATH, methods: ['GET', 'POST'], handler: 'list' }] }, "export const list = () => ({ ok: true, body: 'findings' });\n");
  pluginDir(root, 'zz-asks', { depends: ['oracle-dig'], host: { needs: ['plugins'] }, apiRoutes: [{ path: '/api/zz-asks', handler: 'go' }] }, "export const go = async (ctx) => ({ ok: true, body: await ctx.host.plugins.call('oracle-dig', 'list') });\n");
  const app = createApp({ unifiedPlugins: await loadUnifiedPlugins({ dirs: [root] }) });
  return async (path: string, headers: Record<string, string>, method = 'GET') => { const res = await app.handle(new Request(`http://localhost${path}`, { method, headers })); return { status: res.status, said: await res.text() }; };
}

for (const version of ['1.0.0', '1.1.0', '1.1.1-alpha.1', '0.9.9']) test(`${version}: the master token only`, async () => {
  const ask = await start(version);
  expect(await ask(PATH, LOGIN)).toEqual({ status: 403, said: expect.stringContaining('This needs the master token of this server') });
  expect((await ask(PATH, bearer(MASTER))).status).toBe(200);
  expect((await ask('/api/zz-asks', LOGIN)).said).toContain('for the owner of this server'); // nor through another plugin
});

for (const version of ['1.1.1', '1.1.1+build.7', '1.2.0-alpha.1', '26.12.22-alpha.2110']) test(`${version}: an admin login reads them`, async () => {
  const ask = await start(version);
  expect((await ask(PATH, LOGIN)).status).toBe(200);
  expect((await ask(PATH, LOGIN, 'POST')).status).toBe(403);
});

test('no version that can be read, or another plugin at the same path, whatever its version: the token', () => {
  for (const version of [undefined, '', 'new', '1.1', 'v9', '1.1.1.1']) expect([version, loginMayRead('oracle-dig', 'GET', PATH, version)]).toEqual([version, false]);
  expect(loginMayRead('oracle-dig', 'GET', PATH, '1.1.1')).toBe(true);
  expect(loginMayRead('zz-fork', 'GET', PATH, '9.0.0')).toBe(false);
});

test('a version nobody can order is no version', () => {
  for (const version of ['99999999999999999999.0.0', '1.1.99999999999999999999', '01.1.1', '1.1.1-', '1.1.1+a..b']) expect([version, loginMayRead('oracle-dig', 'GET', '/api/plugins/oracle-dig', version)]).toEqual([version, false]);
  for (const version of ['1.1.1', '1.1.1+build.7', '1.10.0', '2.0.0-alpha.1']) expect([version, loginMayRead('oracle-dig', 'GET', '/api/plugins/oracle-dig', version)]).toEqual([version, true]);
});
