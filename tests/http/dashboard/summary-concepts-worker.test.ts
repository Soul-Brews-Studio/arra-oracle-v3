import { afterAll, expect, test } from 'bun:test';
import { like } from 'drizzle-orm';
import { mkdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

// GET /api/dashboard/summary must answer without counting concepts on the server thread. Counting them inline read
// every document's concepts and held every other request for 10-30 s on a 524k-document index (2026-12-07). The
// first call says `counting`, the count worker does the work, and a later call carries the totals.
const saved = { dir: process.env.ORACLE_DATA_DIR, db: process.env.ORACLE_DB_PATH, worker: process.env.ORACLE_COUNT_WORKER };
const root = join(tmpdir(), `arra-concepts-worker-${Date.now()}-${Math.random().toString(16).slice(2)}`);
const dbPath = join(root, 'oracle.db');
mkdirSync(root, { recursive: true });
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = dbPath;
delete process.env.ORACLE_COUNT_WORKER;

const dbMod = await import('../../../src/db/index.ts');
dbMod.resetDefaultDatabaseForTests(dbPath);
const tenantMod = await import('../../../src/middleware/tenant.ts');
const { default: dashboardRoutes } = await import('../../../src/routes/dashboard/routes.gen.ts');

const stamp = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const now = Date.now();
[['alpha', 'beta'], ['alpha'], ['gamma', 'alpha']].forEach((concepts, i) => {
  dbMod.db.insert(dbMod.oracleDocuments).values({
    id: `concepts-worker-${i}-${stamp}`, tenantId: tenantMod.DEFAULT_TENANT_ID, type: 'learning',
    sourceFile: `ψ/memory/concepts-worker-${i}.md`, concepts: JSON.stringify(concepts),
    createdAt: now, updatedAt: now, indexedAt: now, project: 'concepts-worker', createdBy: 'concepts-worker-test',
  }).run();
});

type Summary = { concepts: { total: number; top: Array<{ name: string; count: number }>; counting?: boolean } };
async function summary(): Promise<Summary> {
  const fetchTenant = tenantMod.createTenantFetch((request) => dashboardRoutes.handle(request));
  return await (await fetchTenant(new Request('http://local/api/dashboard/summary'))).json() as Summary;
}

function restore(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

afterAll(() => {
  dbMod.db.delete(dbMod.oracleDocuments).where(like(dbMod.oracleDocuments.id, `%${stamp}%`)).run();
  dbMod.closeDb();
  restore('ORACLE_DATA_DIR', saved.dir);
  restore('ORACLE_DB_PATH', saved.db);
  restore('ORACLE_COUNT_WORKER', saved.worker);
  rmSync(root, { recursive: true, force: true });
});

test('the first summary answers before the concepts are counted', async () => {
  expect((await summary()).concepts).toEqual({ total: 0, top: [], counting: true });
});

test('the count worker counts them, and a later summary carries the totals', async () => {
  let body = await summary();
  for (let i = 0; i < 100 && body.concepts.counting; i++) {
    await Bun.sleep(50);
    body = await summary();
  }
  expect(body.concepts.counting).toBeUndefined();
  expect(body.concepts.total).toBe(3);
  expect(body.concepts.top[0]).toEqual({ name: 'alpha', count: 3 });
});
