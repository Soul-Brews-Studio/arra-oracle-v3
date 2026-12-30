// The whole server as it is mounted (createApp behind the fetch chain) on a scratch data dir and a scratch repo root,
// for the "a new space is made by an admin" tests (#3388). Call mount() once at the top of a test file: it sets the env
// before the server modules load and puts it back afterwards. Secrets are made here, never written in a test.
import { afterAll } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

type Env = Record<string, string | undefined>;
const CLEAR = ['ARRA_API_KEY', 'ARRA_API_TOKEN', 'ORACLE_MCP_HTTP_TOKEN', 'ARRA_ADMIN_LOGINS', 'ORACLE_TENANT_TOKENS', 'ORACLE_TENANT_API_KEYS',
  'ORACLE_PRIVATE_SPACES', 'ARRA_TRUSTED_HOSTS', 'ARRA_TRUST_TAILSCALE_IDENTITY', 'ARRA_CORS_ORIGINS', 'ORACLE_CORS_ORIGIN', 'CORS_ORIGIN',
  'ORACLE_DISABLE_MIDDLEWARE', 'ORACLE_TENANT', 'ORACLE_TENANT_ID', 'ARRA_CONNECT_SPACES', 'ORACLE_READ_ONLY'];

export const LOCAL = 'localhost:47778';
export const TAILNET = 'box.tailnet-name.ts.net:47778';
/** The hosted Studio: on the default CORS allow-list. */
export const HOSTED = 'https://studio.buildwithoracle.com';
export const ADMIN_LOGIN = 'boss@acme.test';

/** A fresh secret for one test file. */
export const secret = (label: string): string => `${label}-${randomUUID()}`;
export const bearer = (value: string) => ({ authorization: `Bearer ${value}` });
export const asSpace = (id: string, spaceToken?: string) => ({ 'x-oracle-tenant': id, ...(spaceToken ? { 'x-oracle-tenant-token': spaceToken } : {}) });
/** An ARRA_ADMIN_LOGINS login as `tailscale serve` relays it: from loopback, on the tailnet Host, same-origin. */
export const adminLogin = () => ({ host: TAILNET, 'tailscale-user-login': ADMIN_LOGIN, 'x-forwarded-for': '100.64.0.7', 'sec-fetch-site': 'same-origin', 'x-requested-with': 'arra-studio' });

/** `pluginDirs`: plugin folders the real loader loads (their routes are mounted); none = no plugin. */
export async function mount(env: Env = {}, pluginDirs: string[] = []) {
  const scratch = tempDir('space-create-');
  const repoRoot = join(scratch, 'repo');
  mkdirSync(join(repoRoot, 'ψ/memory/learnings'), { recursive: true });
  const wanted: Env = { ...Object.fromEntries(CLEAR.map((key) => [key, undefined])), ORACLE_DATA_DIR: scratch, HOME: scratch,
    ORACLE_DB_PATH: join(scratch, 'oracle.db'), ORACLE_REPO_ROOT: repoRoot, ORACLE_EMBEDDER: 'none', ORACLE_VECTOR_DB: 'sqlite-vec', ...env };
  const saved: Env = {};
  for (const [key, value] of Object.entries(wanted)) {
    saved[key] = process.env[key];
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
  afterAll(() => {
    for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  });

  await import('@/config.ts');
  const dbMod = await import('@/db/index.ts');
  dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH!);
  const { createApp } = await import('@/server.ts');
  const { wrapFetchChain } = await import('@/middleware/chain.ts');
  const stub = { pluginCount: 0, routes: [], mcpTools: [], menu: [], cliSubcommands: [], servers: [],
    callMcpTool: async () => ({}), pluginStatuses: () => [], pluginRegistry: () => [],
    init: async () => {}, reload: async () => {}, stop: async () => {} } as any;
  const runtime = pluginDirs.length ? await (await import('@/plugins/unified-loader.ts')).loadUnifiedPlugins({ dirs: pluginDirs }) : stub;
  const app = createApp({ unifiedPlugins: runtime, dataDir: scratch, vectorUrl: '' });
  const serve = wrapFetchChain((req) => app.handle(req));

  /** One request as a socket on this machine sends it. A `host` header picks the Host (the URL is built from it, as Bun does). */
  async function ask(method: string, path: string, headers: Record<string, string> = {}, body?: unknown) {
    const host = headers.host ?? LOCAL;
    const res = await serve(new Request(`http://${host}${path}`, {
      method,
      headers: { 'x-arra-peer-ip': '127.0.0.1', host, ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }));
    const text = await res.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, headers: res.headers, text, json };
  }
  let n = 0;
  /** POST /api/learn: one new note in the space the headers name. */
  const learn = (headers: Record<string, string> = {}) => ask('POST', '/api/v1/learn', headers, { pattern: `space create note ${++n} ${randomUUID()}` });
  const count = (sql: string, ...params: string[]) => (dbMod.sqlite.prepare(sql).get(...params) as { n: number }).n;
  /** Stored rows of a space, any spelling: [tenants rows, document rows]. */
  const rows = (space: string): [number, number] => [
    count('SELECT COUNT(*) AS n FROM tenants WHERE lower(id) = ?', space.toLowerCase()),
    count('SELECT COUNT(*) AS n FROM oracle_documents WHERE lower(tenant_id) = ?', space.toLowerCase()),
  ];
  /** A space as an admin made it earlier: its row only, no token. */
  const addSpaceRow = (id: string) => dbMod.sqlite.prepare('INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(id, id, 'active', Date.now(), Date.now());
  return { ask, learn, rows, addSpaceRow, dbMod, scratch };
}
