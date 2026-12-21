// Shared by the from-search tests: a temp database, the traces routes behind the tenant middleware, and cleanup.
import { mkdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const saved = { dataDir: process.env.ORACLE_DATA_DIR, dbPath: process.env.ORACLE_DB_PATH };
const root = join(tmpdir(), `arra-from-search-${Date.now()}-${Math.random().toString(16).slice(2)}`);
const dbPath = join(root, 'oracle.db');
mkdirSync(root, { recursive: true });
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = dbPath;

export const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(dbPath);
export const tenantMod = await import('@/middleware/tenant.ts');
const { default: tracesApi } = await import('@/routes/traces/routes.gen.ts');
const handler = tenantMod.createTenantFetch((request) => tracesApi.handle(request));

export async function call(path: string, init: RequestInit & { tenant?: string } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (init.tenant) headers[tenantMod.TENANT_HEADER] = init.tenant;
  const response = await handler(new Request(`http://local${path}`, { ...init, headers }));
  return { status: response.status, json: await response.json().catch(() => null) as Record<string, any> | null };
}

export const postFromSearch = (body: unknown, tenant?: string) =>
  call('/api/traces/from-search', { method: 'POST', body: JSON.stringify(body), tenant });

export const traceCount = () => dbMod.db.select().from(dbMod.traceLog).all().length;

export function cleanup() {
  dbMod.closeDb();
  for (const [name, value] of [['ORACLE_DATA_DIR', saved.dataDir], ['ORACLE_DB_PATH', saved.dbPath]] as const) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  rmSync(root, { recursive: true, force: true });
}
