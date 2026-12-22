// The gated plugins and settings routers must be what src/server.ts mounts (#3388): the other tests build them directly, so a server.ts that
// went back to the ungated routes.gen.ts would leave every one of them green.
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const scratch = mkdtempSync(join(tmpdir(), 'admin-surface-mount-'));
const saved: Record<string, string | undefined> = {};
for (const [key, value] of Object.entries({ ORACLE_DATA_DIR: scratch, ORACLE_DB_PATH: join(scratch, 'oracle.db'), ORACLE_EMBEDDER: 'none', ORACLE_VECTOR_DB: 'sqlite-vec', ORACLE_TENANT_TOKENS: '{"acme":"acme-secret"}', ARRA_API_KEY: undefined, ARRA_API_TOKEN: undefined, ORACLE_MCP_HTTP_TOKEN: undefined })) {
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
const { createApiVersionedFetch } = await import('@/middleware/api-version.ts');

const runtime = () => ({ pluginCount: 0, routes: [], mcpTools: [], menu: [], cliSubcommands: [], servers: [],
  callMcpTool: async () => ({}), pluginStatuses: () => [], pluginRegistry: () => [],
  init: async () => {}, reload: async () => {}, stop: async () => {} }) as any;

const SPACE = { 'x-oracle-tenant': 'acme', 'x-oracle-tenant-token': 'acme-secret', 'content-type': 'application/json', host: 'localhost' };

for (const path of ['/api/v1/plugins/install', '/api/v1/plugins/indexes', '/api/v1/settings/tools/toggle']) {
  test(`createApp: POST ${path} with a space token is 403`, async () => {
    const app = createApp({ unifiedPlugins: runtime(), dataDir: scratch, vectorUrl: '' });
    const res = await createApiVersionedFetch((req) => app.handle(req))(new Request(`http://local${path}`, { method: 'POST', headers: SPACE, body: '{}' }));
    expect(res.status).toBe(403);
  });
}
