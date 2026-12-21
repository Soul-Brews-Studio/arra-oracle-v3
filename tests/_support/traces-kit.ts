// Traces in two spaces, behind the real tenant-fetch layer (it carries the X-Oracle-Tenant: * gate, #3369).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = mkdtempSync(path.join(tmpdir(), 'arra-traces-kit-'));
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = path.join(root, 'oracle.db');

export const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { default: tracesApi } = await import('@/routes/traces/routes.gen.ts');
const { FETCH_WRAPS } = await import('@/middleware/chain.ts');

export const EVERYTHING = { 'x-oracle-tenant': '*' };
export const TENANTS = ['blue-river', 'cedar'] as const;
const now = Date.now();
for (const [i, tenantId] of TENANTS.entries()) {
  dbMod.db.insert(dbMod.traceLog).values([
    { traceId: `${tenantId}-root`, tenantId, query: `root of ${tenantId}`, childTraceIds: JSON.stringify([`${tenantId}-child`]), createdAt: now + i, updatedAt: now + i },
    { traceId: `${tenantId}-child`, tenantId, query: `child of ${tenantId}`, parentTraceId: `${tenantId}-root`, depth: 1, createdAt: now + 10 + i, updatedAt: now + 10 + i },
  ]).run();
}

const handler = FETCH_WRAPS['tenant-fetch']((request) => tracesApi.handle(request));
export async function ask(route: string, headers: Record<string, string> = {}) {
  const res = await handler(new Request(`http://local${route}`, { headers }));
  return { status: res.status, body: await res.json() as any };
}
