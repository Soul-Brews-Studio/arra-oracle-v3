import { afterAll, describe, expect, test } from 'bun:test';
import { mkdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const savedDataDir = process.env.ORACLE_DATA_DIR;
const savedDbPath = process.env.ORACLE_DB_PATH;
const savedRepoRoot = process.env.ORACLE_REPO_ROOT;
const root = join(tmpdir(), `auth-tenant-${Date.now()}-${Math.random().toString(16).slice(2)}`);
const dbPath = join(root, 'oracle.db');

mkdirSync(root, { recursive: true });
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = dbPath;
process.env.ORACLE_REPO_ROOT = root;

const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(dbPath);
const { default: authRoutes } = await import('@/routes/auth/routes.gen.ts');
const { createTenantFetch, runWithTenant, TENANT_HEADER } = await import('@/middleware/tenant.ts');
const { setScopedSetting } = await import('@/db/scoped-settings.ts');

const stamp = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const tenantA = `auth-a-${stamp}`;
const tenantB = `auth-b-${stamp}`;
const password = `pw-${stamp}`;
const passwordHash = await Bun.password.hash(password);

for (const tenantId of [tenantA, tenantB]) {
  runWithTenant(tenantId, () => {
    setScopedSetting('auth_enabled', 'true');
    setScopedSetting('auth_local_bypass', 'false');
    setScopedSetting('auth_password_hash', passwordHash);
  });
}

function restore(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

function requestFor(handler: { handle: (request: Request) => Response | Promise<Response> }, tenantId: string, path: string, init: RequestInit = {}) {
  return createTenantFetch((request) => handler.handle(request))(new Request(`http://local${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', [TENANT_HEADER]: tenantId, ...(init.headers ?? {}) },
  }));
}

function sessionCookie(response: Response): string {
  const raw = response.headers.get('set-cookie') ?? '';
  const value = raw.match(/oracle_session=([^;]+)/)?.[1];
  expect(value).toBeTruthy();
  return `oracle_session=${value}`;
}

async function status(tenantId: string, cookie?: string) {
  const headers = cookie ? { cookie } : {};
  const res = await requestFor(authRoutes, tenantId, '/api/auth/status', { headers });
  return { res, body: await res.json() as Record<string, unknown> };
}

afterAll(() => {
  restore('ORACLE_DATA_DIR', savedDataDir);
  restore('ORACLE_DB_PATH', savedDbPath);
  restore('ORACLE_REPO_ROOT', savedRepoRoot);
  rmSync(root, { recursive: true, force: true });
});

describe('tenant-scoped auth', () => {
  test('does not authenticate another tenant with the first tenant session cookie', async () => {
    const login = await requestFor(authRoutes, tenantA, '/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
    expect(login.status).toBe(200);
    const cookie = sessionCookie(login);

    expect((await status(tenantA, cookie)).body).toMatchObject({ authenticated: true, tenantId: tenantA });
    expect((await status(tenantB, cookie)).body).toMatchObject({ authenticated: false, tenantId: tenantB });
  });
});
