// Through the server as it is mounted (#3388): with ARRA_API_TOKEN set, every /api request needs that Bearer. An ARRA_ADMIN_LOGINS login
// relayed by tailscale serve is refused without it (401) on the tailnet Host, on loopback and on any other Host; with it, it passes.
import { afterAll, expect, test } from 'bun:test';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

const scratch = tempDir('admin-surface-host-');
const saved: Record<string, string | undefined> = {};
for (const [key, value] of Object.entries({ ORACLE_DATA_DIR: scratch, ORACLE_DB_PATH: join(scratch, 'oracle.db'), ORACLE_EMBEDDER: 'none', ORACLE_VECTOR_DB: 'sqlite-vec', ARRA_API_TOKEN: 'api-token-for-test', ARRA_ADMIN_LOGINS: 'boss@acme.test', ARRA_API_KEY: undefined, ORACLE_MCP_HTTP_TOKEN: undefined, ORACLE_TENANT_TOKENS: undefined, ARRA_TRUSTED_HOSTS: undefined, ARRA_TRUST_TAILSCALE_IDENTITY: undefined })) {
  saved[key] = process.env[key];
  if (value === undefined) delete process.env[key]; else process.env[key] = value;
}
afterAll(() => {
  for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  rmSync(scratch, { recursive: true, force: true });
});

await import('@/config.ts');
const dbModule = await import('@/db/index.ts');
dbModule.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH!);
const { createApp } = await import('@/server.ts');
const { wrapFetchChain } = await import('@/middleware/chain.ts');

const runtime = () => ({ pluginCount: 0, routes: [], mcpTools: [], menu: [], cliSubcommands: [], servers: [],
  callMcpTool: async () => ({}), pluginStatuses: () => [], pluginRegistry: () => [],
  init: async () => {}, reload: async () => {}, stop: async () => {} }) as any;
const app = createApp({ unifiedPlugins: runtime(), dataDir: scratch, vectorUrl: '' });
const serve = wrapFetchChain((req) => app.handle(req));

const BEARER = { authorization: 'Bearer api-token-for-test' };
const ask = async (path: string, host: string, method = 'GET', extra: Record<string, string> = {}) => (await serve(new Request(`http://${host}${path}`, {
  method,
  headers: { 'x-arra-peer-ip': '127.0.0.1', 'tailscale-user-login': 'boss@acme.test', 'sec-fetch-site': 'same-origin', 'x-requested-with': 'arra-studio', host,
    ...(method === 'GET' ? {} : { 'content-type': 'application/json' }), ...extra },
  ...(method === 'GET' ? {} : { body: '{}' }),
}))).status;

const TAILNET = 'box.tail1234.ts.net:47778';
const HOSTS = [TAILNET, 'box.tail1234.ts.net', '100.101.102.103:47778', 'localhost:47778', '127.0.0.1:47778', '[::1]:47778', 'evil.example:47778'];

test('an admin login with no Bearer is refused at the api-token layer on every Host, read and write', async () => {
  for (const host of HOSTS) {
    expect([host, await ask('/api/v1/arra/status', host)]).toEqual([host, 401]);
    expect([host, await ask('/api/v1/search?q=a', host)]).toEqual([host, 401]);
    expect([host, await ask('/api/v1/settings/tools/toggle', host, 'POST')]).toEqual([host, 401]);
  }
});

test('the refusal is the api-token one, and a wrong Bearer does not change it', async () => {
  const res = await serve(new Request(`http://${TAILNET}/api/v1/search?q=a`, { headers: { 'x-arra-peer-ip': '127.0.0.1', 'tailscale-user-login': 'boss@acme.test', host: TAILNET } }));
  expect(res.status).toBe(401);
  expect(await res.text()).toContain('api_auth_required');
  expect(await ask('/api/v1/search?q=a', TAILNET, 'GET', { authorization: 'Bearer nope' })).toBe(401);
});

test('the same login with the right Bearer passes it, on the tailnet Host and on loopback', async () => {
  for (const host of [TAILNET, 'localhost:47778']) {
    expect([host, await ask('/api/v1/arra/status', host, 'GET', BEARER)]).toEqual([host, 200]);
    expect([401, 403]).not.toContain(await ask('/api/v1/settings/tools/toggle', host, 'POST', BEARER));
  }
});

test('a non-admin login and a cross-site write stay refused', async () => {
  expect(await ask('/api/v1/arra/status', TAILNET, 'GET', { 'tailscale-user-login': 'eve@acme.test' })).toBe(401);
  expect(await ask('/api/v1/learn', TAILNET, 'POST', { 'sec-fetch-site': 'cross-site' })).toBe(403);
  // On a store-admin route that gate answers first, and it refuses a cross-site write by an admin login itself.
  expect(await ask('/api/v1/settings/tools/toggle', TAILNET, 'POST', { 'sec-fetch-site': 'cross-site' })).toBe(403);
});

test('the open roots stay open without the Bearer', async () => {
  expect(await ask('/api/health', TAILNET)).toBe(200);
});
