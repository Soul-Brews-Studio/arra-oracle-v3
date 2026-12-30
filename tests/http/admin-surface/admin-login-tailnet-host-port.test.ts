// Pins what tailscale serve really sends (checked on a live box, 2026-12-22): it keeps the client's Host, so the server sees
// `<name>.<tailnet>.ts.net:<port>`, port included, over plain http. For the store-admin gate (and the /api/arra owner check) an
// ARRA_ADMIN_LOGINS login counts on that Host and on loopback; on any other Host it is an anonymous request (fail closed). Through the
// server as it is mounted (#3388). No ARRA_API_TOKEN here: that layer takes no login at all (admin-login-host.test.ts).
import { afterAll, expect, test } from 'bun:test';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

const scratch = tempDir('admin-tailnet-host-port-');
const saved: Record<string, string | undefined> = {};
for (const [key, value] of Object.entries({ ORACLE_DATA_DIR: scratch, ORACLE_DB_PATH: join(scratch, 'oracle.db'), ORACLE_EMBEDDER: 'none', ORACLE_VECTOR_DB: 'sqlite-vec', ARRA_API_TOKEN: undefined, ARRA_ADMIN_LOGINS: 'boss@acme.test', ARRA_API_KEY: undefined, ORACLE_MCP_HTTP_TOKEN: undefined, ORACLE_TENANT_TOKENS: undefined, ARRA_TRUSTED_HOSTS: undefined, ARRA_TRUST_TAILSCALE_IDENTITY: undefined })) {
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

// The URL is built from the Host, as Bun builds request.url on a real socket.
const LOGIN = 'boss@acme.test';
const owner = async (host: string, login: string | null = LOGIN) => (await serve(new Request(`http://${host}/api/v1/arra/status`, {
  headers: { 'x-arra-peer-ip': '127.0.0.1', host, ...(login ? { 'tailscale-user-login': login } : {}) },
}))).status;
/** A store-admin gated write (storeAdminDenied): POST /api/settings/tools/toggle. */
const write = async (host: string, login: string | null = LOGIN) => (await serve(new Request(`http://${host}/api/v1/settings/tools/toggle`, {
  method: 'POST', body: '{}',
  headers: { 'x-arra-peer-ip': '127.0.0.1', host, 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', 'x-requested-with': 'arra-studio', ...(login ? { 'tailscale-user-login': login } : {}) },
}))).status;

const TAILNET = 'box.tailnet-name.ts.net:47778';
const FOREIGN = ['box.example.com:47778', 'evil.example:47778', 'box.tailnet-name.ts.net.evil.example:47778', 'ts.net:47778',
  'box-ts.net:47778', '192.168.1.20:47778', '8.8.8.8:47778', 'oracle-box:47778'];

test('the login is an admin on the Host tailscale serve forwards (the tailnet name with its port), and on loopback', async () => {
  for (const host of [TAILNET, 'localhost:47778', '127.0.0.1:47778']) {
    expect([401, 403]).not.toContain(await write(host));
    expect([host, await owner(host)]).toEqual([host, 200]);
  }
});

test('the same login on any other non-loopback Host is not trusted', async () => {
  for (const host of FOREIGN) {
    expect([host, await write(host)]).toEqual([host, 401]);
    expect([host, await owner(host)]).toEqual([host, 403]);
  }
});

test('the tailnet Host alone is no credential: no login is 401, a login that is not an admin is 403', async () => {
  expect(await write(TAILNET, null)).toBe(401);
  expect(await write(TAILNET, 'eve@acme.test')).toBe(403);
  expect(await owner(TAILNET, 'eve@acme.test')).toBe(403);
});
