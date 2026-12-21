// Traces in two spaces, behind the real tenant-fetch layer (it carries the X-Oracle-Tenant: * gate, #3369).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = mkdtempSync(path.join(tmpdir(), 'arra-traces-kit-'));
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = path.join(root, 'oracle.db');
process.env.ORACLE_REPO_ROOT = root; // a distill writes its learning file here, never into the checkout

export const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { default: tracesApi } = await import('@/routes/traces/routes.gen.ts');
const { FETCH_WRAPS } = await import('@/middleware/chain.ts');

/** Notes in the database (a distill writes one learning). */
export const learningCount = () => (dbMod.sqlite.query('SELECT count(*) AS n FROM oracle_documents').get() as { n: number }).n;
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
export async function ask(route: string, headers: Record<string, string> = {}, method = 'GET', body?: unknown) {
  const init: RequestInit = body === undefined ? { method, headers } : { method, headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) };
  const res = await handler(new Request(`http://local${route}`, init));
  return { status: res.status, body: await res.json() as any };
}
