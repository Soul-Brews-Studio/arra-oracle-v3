// Shared by the GET /api/traces/:id/doc-ids tests: a temp database, a trace that found paths, and documents indexed from them.
import { afterAll } from 'bun:test';
import { mkdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const saved = { data: process.env.ORACLE_DATA_DIR, db: process.env.ORACLE_DB_PATH };
const root = join(tmpdir(), `arra-trace-docids-${Date.now()}-${Math.random().toString(16).slice(2)}`);
const dbPath = join(root, 'oracle.db');
mkdirSync(root, { recursive: true });
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = dbPath;

const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(dbPath);
const tenantMod = await import('@/middleware/tenant.ts');
const { default: tracesApi } = await import('@/routes/traces/routes.gen.ts');

export const stamp = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const handler = tenantMod.createTenantFetch((request) => tracesApi.handle(request));

export function insertTrace(traceId: string, tenantId: string, found: { files?: string[]; learnings?: string[]; retros?: string[] }) {
  const now = Date.now();
  dbMod.db.insert(dbMod.traceLog).values({
    traceId, tenantId, query: `trace ${traceId}`, createdAt: now, updatedAt: now,
    foundFiles: JSON.stringify((found.files ?? []).map((path) => ({ path, type: 'learning' }))),
    foundLearnings: JSON.stringify(found.learnings ?? []),
    foundRetrospectives: JSON.stringify(found.retros ?? []),
  }).run();
}

export function insertDoc(id: string, tenantId: string, sourceFile: string, supersededBy: string | null = null) {
  const now = Date.now();
  dbMod.db.insert(dbMod.oracleDocuments).values({
    id, tenantId, type: 'learning', sourceFile, concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now, supersededBy,
  }).run();
}

export async function docIds(tenantId: string, traceId: string) {
  const res = await handler(new Request(`http://local/api/traces/${traceId}/doc-ids`, { headers: { [tenantMod.TENANT_HEADER]: tenantId } }));
  return { status: res.status, body: await res.json() as { ids?: Record<string, string>; error?: string } };
}

afterAll(() => {
  dbMod.closeDb();
  for (const [name, value] of [['ORACLE_DATA_DIR', saved.data], ['ORACLE_DB_PATH', saved.db]] as const) {
    if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
  rmSync(root, { recursive: true, force: true });
});
