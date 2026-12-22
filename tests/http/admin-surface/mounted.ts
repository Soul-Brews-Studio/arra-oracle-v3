// The whole server as it is mounted (createApp behind the fetch chain) on a scratch data dir, with the env a test names (#3388).
// Call it once at the top of a test file: it sets the env before the server modules load and puts it back afterwards.
import { afterAll } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

type Env = Record<string, string | undefined>;
const CLEAR = ['ARRA_API_KEY', 'ARRA_API_TOKEN', 'ORACLE_MCP_HTTP_TOKEN', 'ARRA_ADMIN_LOGINS', 'ORACLE_TENANT_TOKENS', 'ORACLE_TENANT_API_KEYS',
  'ORACLE_PRIVATE_SPACES', 'ARRA_TRUSTED_HOSTS', 'ARRA_TRUST_TAILSCALE_IDENTITY', 'ARRA_CORS_ORIGINS', 'ORACLE_CORS_ORIGIN', 'CORS_ORIGIN',
  'ORACLE_DISABLE_MIDDLEWARE'];

export const PEER = { 'x-arra-peer-ip': '127.0.0.1' };
/** The hosted Studio: on the default CORS allow-list, and another site to a box on localhost. */
export const HOSTED = 'https://studio.buildwithoracle.com';
/** The Vite dev page: on the allow-list too, same site as localhost:47778 but another origin. */
export const DEV = 'http://localhost:3000';
export const TAILNET = 'box.tailnet-name.ts.net:47778';

export async function mount(env: Env = {}) {
  const scratch = mkdtempSync(join(tmpdir(), 'admin-surface-mounted-'));
  const wanted: Env = { ...Object.fromEntries(CLEAR.map((key) => [key, undefined])), ORACLE_DATA_DIR: scratch,
    ORACLE_DB_PATH: join(scratch, 'oracle.db'), ORACLE_EMBEDDER: 'none', ORACLE_VECTOR_DB: 'sqlite-vec', ...env };
  const saved: Env = {};
  for (const [key, value] of Object.entries(wanted)) {
    saved[key] = process.env[key];
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
  afterAll(() => {
    for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    rmSync(scratch, { recursive: true });
  });

  await import('@/config.ts');
  const dbModule = await import('@/db/index.ts');
  dbModule.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH!);
  const { createApp } = await import('@/server.ts');
  const { wrapFetchChain } = await import('@/middleware/chain.ts');
  const runtime = { pluginCount: 0, routes: [], mcpTools: [], menu: [], cliSubcommands: [], servers: [],
    callMcpTool: async () => ({}), pluginStatuses: () => [], pluginRegistry: () => [],
    init: async () => {}, reload: async () => {}, stop: async () => {} } as any;
  const app = createApp({ unifiedPlugins: runtime, dataDir: scratch, vectorUrl: '' });
  const serve = wrapFetchChain((req) => app.handle(req));

  /** The URL is built from the Host, as Bun builds request.url on a real socket. */
  const ask = (method: string, path: string, host: string, headers: Record<string, string> = {}) => serve(new Request(`http://${host}${path}`, {
    method,
    headers: { ...PEER, host, ...(method === 'GET' ? {} : { 'content-type': 'application/json' }), ...headers },
    ...(method === 'GET' ? {} : { body: '{}' }),
  }));
  /** What Studio reads to show or hide its admin controls. */
  const me = async (host: string, headers: Record<string, string> = {}) => (await (await ask('GET', '/api/v1/connect/me', host, headers)).json()) as any;
  /** A store-admin gated write. `{}` is not a valid body, so a caller the gate lets through gets a 4xx that is neither 401 nor 403. */
  const write = (host: string, headers: Record<string, string> = {}, path = '/api/v1/settings/tools/toggle') => ask('POST', path, host, headers);
  return { ask, me, write };
}
