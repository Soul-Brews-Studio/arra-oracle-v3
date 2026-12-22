// One made-up box for "whose file is it": a repo root that is the ghq root too, a private space `relic`, a named space `acme`, and every
// kind of caller. `sowOldRows` fills the database file before any server reads it, as rows of an earlier day.
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import { join } from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

export const root = tempDir('zz-file-owner-');
export const code = join(root, 'code'), data = join(root, 'data'), dbFile = join(data, 'oracle.db');
export const MASTER = 'made-up-master', SECRET = 'zz-secret-harbor';
export const SETTINGS: Record<string, string | undefined> = {
  HOME: join(root, 'home'), ORACLE_DATA_DIR: data, ORACLE_DB_PATH: dbFile, ORACLE_REPO_ROOT: code, GHQ_ROOT: code, ORACLE_EMBEDDER: 'none', ORACLE_FILE_WATCHER: '0',
  ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_API_TOKEN: '', ARRA_API_KEY: '', ORACLE_TENANT_API_KEYS: '', ARRA_ADMIN_LOGINS: 'boss@acme.test',
  ORACLE_TENANT_TOKENS: '{"acme":"made-up-acme","relic":"made-up-relic"}', ORACLE_PRIVATE_SPACES: 'relic',
};
export const OPEN_LOCAL = { ORACLE_MCP_HTTP_TOKEN: '', ARRA_ADMIN_LOGINS: '', ORACLE_TENANT_TOKENS: '', ORACLE_PRIVATE_SPACES: '' };

/** As tailscale serve hands it on; the peer address is what Bun.serve adds in a started server. */
const login = (who: string) => ({ 'x-arra-peer-ip': '127.0.0.1', host: 'box.tailnet-name.ts.net:47778', 'x-forwarded-for': '100.64.0.7', 'tailscale-user-login': who });
const studio = { 'sec-fetch-site': 'same-origin', 'x-requested-with': 'arra-studio' };
export const master = { authorization: `Bearer ${MASTER}` };
export const admin = { ...login('boss@acme.test'), ...studio };
export const relic = { 'x-oracle-tenant': 'relic', 'x-oracle-tenant-token': 'made-up-relic' };
export const acme = { 'x-oracle-tenant': 'acme', 'x-oracle-tenant-token': 'made-up-acme' };
/** Callers who are not the owner. */
export const OTHERS: Record<string, Record<string, string>> = {
  nobody: {}, 'a wrong token': { authorization: 'Bearer made-up-wrong' }, 'a login that is no admin': { ...login('ann@acme.test'), ...studio },
  "the admin's login on another site's page": { ...login('boss@acme.test'), 'sec-fetch-site': 'cross-site', origin: 'https://zz.example.test' },
  'a named space with its token': acme, 'a named space without its token': { 'x-oracle-tenant': 'acme' },
};

export const put = (rel: string, text: string) => { const file = join(code, rel); fs.mkdirSync(join(file, '..'), { recursive: true }); fs.writeFileSync(file, text); };
export const text = (rel: string) => fs.readFileSync(join(code, rel), 'utf8');
export function rows<T>(sql: string, ...params: string[]): T[] {
  const db = new Database(dbFile, { readonly: true });
  try { return db.query<T, string[]>(sql).all(...params); } finally { db.close(); }
}

export interface OldRow { id: string; file: string; by: string | null; space?: string; type?: string; body?: string; supersededBy?: string }
/** Rows as an earlier server left them. `sqlite` is an open, migrated database. */
export function sow(sqlite: { prepare(sql: string): { run(...params: any[]): unknown } }, old: OldRow[]): void {
  for (const r of old) {
    sqlite.prepare(`INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, created_by, tier, superseded_by, superseded_at)
      VALUES (?, ?, ?, ?, '[]', 1000, 1000, 1000, ?, 'learning', ?, ?)`).run(r.id, r.space ?? 'default', r.type ?? 'learning', r.file, r.by, r.supersededBy ?? null, r.supersededBy ? 1000 : null);
    sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(r.id, r.body ?? `text of ${r.id}`, '');
  }
}
/** Opens and migrates the database file, runs `fill` on it, closes it. Sets process.env to SETTINGS. */
export async function beforeTheServer(fill: (sqlite: any) => void | Promise<void>): Promise<void> {
  Object.assign(process.env, SETTINGS);
  fs.mkdirSync(data, { recursive: true });
  const dbMod = await import('@/db/index.ts');
  dbMod.resetDefaultDatabaseForTests(dbFile);
  await fill(dbMod.sqlite);
  dbMod.closeDb();
}
/** The whole app in this process, as Bun.serve calls it. */
export async function appHere(): Promise<(method: string, path: string, headers?: Record<string, string>, body?: unknown) => Promise<{ status: number; text: string }>> {
  Object.assign(process.env, SETTINGS);
  fs.mkdirSync(data, { recursive: true });
  const dbMod = await import('@/db/index.ts');
  dbMod.resetDefaultDatabaseForTests(dbFile);
  const [{ createApp }, { wrapFetchChain }, { loadUnifiedPlugins }] = await Promise.all([import('@/server.ts'), import('@/middleware/chain.ts'), import('@/plugins/unified-loader.ts')]);
  const app = createApp({ unifiedPlugins: await loadUnifiedPlugins({ dirs: [join(process.cwd(), 'src/plugins')] }) });
  const whole = wrapFetchChain((request) => app.fetch(request));
  return async (method, path, headers = {}, body) => {
    const res = await whole(new Request(`http://localhost/api/v1/${path}`, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) }));
    return { status: res.status, text: await res.text() };
  };
}
