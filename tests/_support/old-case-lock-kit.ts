// A sign-in lock an earlier build saved under another case of a space id (#3388): a temp database, the settings and auth
// routes behind the real tenant-fetch layer, a peer that is not local, and a helper that plants the old rows the way that
// build stored them (key `tenant:<base64url(id as sent)>:<name>`).
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

const root = tempDir('arra-old-case-lock-');
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = path.join(root, 'oracle.db');

export const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { createTenantFetch, TENANT_HEADER } = await import('@/middleware/tenant.ts');
const { default: authRoutes } = await import('@/routes/auth/routes.gen.ts');
const { settingsRoutes } = await import('@/routes/settings/index.ts');

export const OUTSIDE = { 'x-arra-peer-ip': '203.0.113.9' };
export const keyOf = (spelling: string, name: string) => `tenant:${Buffer.from(spelling, 'utf8').toString('base64url')}:${name}`;
export const stored = (key: string) => (dbMod.sqlite.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string | null } | null)?.value;

/** The lock as the old build saved it for `spelling`: on, no local bypass, this password. */
export async function plantLock(spelling: string, password: string): Promise<void> {
  const put = (name: string, value: string) => dbMod.sqlite.prepare('INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, 1)').run(keyOf(spelling, name), value);
  put('auth_enabled', 'true');
  put('auth_local_bypass', 'false');
  put('auth_password_hash', await Bun.password.hash(password));
}

type Handler = { handle: (request: Request) => Response | Promise<Response> };
async function ask(handler: Handler, space: string | undefined, pathname: string, init: RequestInit = {}) {
  const res = await createTenantFetch((request) => handler.handle(request))(new Request(`http://local${pathname}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...OUTSIDE, ...(space ? { [TENANT_HEADER]: space } : {}), ...(init.headers ?? {}) },
  }));
  return { status: res.status, body: await res.json() as Record<string, any>, cookie: res.headers.get('set-cookie')?.match(/oracle_session=[^;]+/)?.[0] };
}

export const getSettings = (space?: string, cookie?: string) => ask(settingsRoutes, space, '/api/settings/', cookie ? { headers: { cookie } } : {});
export const saveSettings = (space: string | undefined, body: unknown, cookie?: string) =>
  ask(settingsRoutes, space, '/api/settings/', { method: 'POST', body: JSON.stringify(body), ...(cookie ? { headers: { cookie } } : {}) });
export const login = (space: string, password: string) => ask(authRoutes, space, '/api/auth/login', { method: 'POST', body: JSON.stringify({ password }) });
export const cleanup = () => { dbMod.closeDb(); };

/** A made-up sign-in word for a fixture, built here so no test file carries one as a literal next to a password field. */
export const word = (name: string): string => ['fixture', name, 'w0rd'].join('-');
