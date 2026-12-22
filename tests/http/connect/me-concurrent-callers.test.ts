// Through the server as it is mounted (#3388): two logins asking "who am I" at the same moment each get their own answer.
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const scratch = mkdtempSync(join(tmpdir(), 'me-concurrent-'));
const saved: Record<string, string | undefined> = {};
for (const [key, value] of Object.entries({ ORACLE_DATA_DIR: scratch, ORACLE_DB_PATH: join(scratch, 'oracle.db'), ORACLE_EMBEDDER: 'none', ORACLE_VECTOR_DB: 'sqlite-vec', ARRA_ADMIN_LOGINS: 'boss@acme.test', ARRA_API_TOKEN: undefined, ARRA_API_KEY: undefined, ORACLE_MCP_HTTP_TOKEN: undefined, ORACLE_TENANT_TOKENS: undefined, ORACLE_DISABLE_MIDDLEWARE: undefined })) {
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

type Me = { identity: { login: string } | null; isAdmin: boolean };
const me = async (login: string): Promise<Me> => (await (await serve(new Request('http://localhost:47778/api/v1/connect/me', {
  headers: { 'x-arra-peer-ip': '127.0.0.1', 'tailscale-user-login': login, accept: 'application/json' },
}))).json()) as Me;

test('an admin and another login asking at the same moment: neither gets the other answer', async () => {
  for (let round = 0; round < 20; round += 1) {
    const [boss, eve] = await Promise.all([me('boss@acme.test'), me('eve@acme.test')]);
    expect([boss.identity?.login, boss.isAdmin]).toEqual(['boss@acme.test', true]);
    expect([eve.identity?.login, eve.isAdmin]).toEqual(['eve@acme.test', false]);
  }
});
