// Through the server as it is mounted (#3388): a request whose routed path is not the path the gates read is answered 400
// before any gate or route sees it. Ordinary requests are unchanged.
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const scratch = mkdtempSync(join(tmpdir(), 'short-host-path-'));
const saved: Record<string, string | undefined> = {};
for (const [key, value] of Object.entries({ ORACLE_DATA_DIR: scratch, ORACLE_DB_PATH: join(scratch, 'oracle.db'), ORACLE_EMBEDDER: 'none', ORACLE_VECTOR_DB: 'sqlite-vec', ARRA_API_TOKEN: 'api-token-for-test', ARRA_ADMIN_LOGINS: 'boss@acme.test', ORACLE_TENANT_TOKENS: '{"acme":"acme-secret"}', ARRA_API_KEY: undefined, ORACLE_MCP_HTTP_TOKEN: undefined, ORACLE_DISABLE_MIDDLEWARE: 'routed-path' })) {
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
const { middlewareSwitches } = await import('@/middleware/switches.ts');

const runtime = () => ({ pluginCount: 0, routes: [], mcpTools: [], menu: [], cliSubcommands: [], servers: [],
  callMcpTool: async () => ({}), pluginStatuses: () => [], pluginRegistry: () => [],
  init: async () => {}, reload: async () => {}, stop: async () => {} }) as any;
const app = createApp({ unifiedPlugins: runtime(), dataDir: scratch, vectorUrl: '' });
const serve = wrapFetchChain((req) => app.handle(req));

const ask = async (url: string, method = 'GET', body?: unknown) => (await serve(new Request(url, {
  method, headers: { 'x-arra-peer-ip': '100.64.0.9', ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
}))).status;

test('a short Host with a padded path is refused with 400, reads and writes', async () => {
  expect(await ask('http://ab/x/api/search?q=a')).toBe(400);
  expect(await ask('http://ab/x/api/settings/tools/toggle', 'POST', { disable: ['oracle_list'] })).toBe(400);
  expect(await ask('http://ab/x/api/settings/', 'POST', { locale: 'th' })).toBe(400);
  expect(await ask('http://ab/x/api/vector/export')).toBe(400);
  expect(await ask('http://ab/x/api/indexer/start', 'POST', {})).toBe(400);
  expect(await ask('http://ab/x/api/plugins/install', 'POST', {})).toBe(400);
  expect(await ask('http://a/xxx/api/search?q=a')).toBe(400);
  expect(await ask('http://ab/api/v1/search?q=a')).toBe(400);
});

test("a raw '#' in the path is refused with 400 before any gate or route", async () => {
  expect(new Request('http://local/a#/b').url).toBe('http://local/a#/b'); // Bun keeps it, as it does from a raw request line
  expect(await ask('http://local/api/v1/plugins/demo#/state', 'PATCH', { enabled: false })).toBe(400);
  expect(await ask('http://local/api/v1/plugins/demo#/toggle', 'POST', { enabled: true })).toBe(400);
  const asTenant = await serve(new Request('http://local/api/v1/plugins/demo#/toggle', { method: 'POST', body: '{"enabled":true}',
    headers: { 'x-arra-peer-ip': '100.64.0.9', 'content-type': 'application/json', authorization: 'Bearer acme-secret' } }));
  expect(asTenant.status).toBe(400);
  expect(await ask('http://local/api/v1/plugins/demo%23/state', 'PATCH', { enabled: false })).toBe(401);
});

test('an ordinary request is unchanged: 401 without the token, 200 with it, health open', async () => {
  expect(await ask('http://local/api/v1/search?q=a')).toBe(401);
  expect(await ask('http://local/api/v1/settings/tools/toggle', 'POST', { disable: ['oracle_list'] })).toBe(401);
  expect(await ask('http://box:47778/api/health')).toBe(200);
  // An ARRA_ADMIN_LOGINS login relayed from loopback is no pass at the token layer: it needs the Bearer too.
  const asAdminLogin = await serve(new Request('http://localhost:47778/api/v1/search?q=a', { headers: { 'x-arra-peer-ip': '127.0.0.1', 'tailscale-user-login': 'boss@acme.test' } }));
  expect(asAdminLogin.status).toBe(401);
  const withToken = await serve(new Request('http://local/api/v1/search?q=a', { headers: { 'x-arra-peer-ip': '100.64.0.9', authorization: 'Bearer api-token-for-test' } }));
  expect(withToken.status).toBe(200);
});

test('the layer is first in the chain and cannot be switched off', () => {
  const switches = middlewareSwitches();
  expect(switches.on[0]).toBe('routed-path');
  expect(switches.refused.map((r) => r.name)).toEqual(['routed-path']);
});
