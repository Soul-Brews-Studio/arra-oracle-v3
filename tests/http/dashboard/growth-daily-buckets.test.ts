import { afterAll, expect, test } from 'bun:test';
import { like } from 'drizzle-orm';
import { mkdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

// GET /api/dashboard/growth counts documents per day in one grouped pass over idx_documents_tenant_created
// (migration 0045). It used to run one count per day, each walking every tenant document (2026-12-07).
const saved = { dir: process.env.ORACLE_DATA_DIR, db: process.env.ORACLE_DB_PATH };
const root = join(tmpdir(), `arra-growth-${Date.now()}-${Math.random().toString(16).slice(2)}`);
const dbPath = join(root, 'oracle.db');
mkdirSync(root, { recursive: true });
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = dbPath;

const dbMod = await import('../../../src/db/index.ts');
dbMod.resetDefaultDatabaseForTests(dbPath);
const tenantMod = await import('../../../src/middleware/tenant.ts');
const { default: dashboardRoutes } = await import('../../../src/routes/dashboard/routes.gen.ts');

const DAY = 24 * 60 * 60 * 1000;
const stamp = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const now = Date.now();
// Days ago: 0.5 lands in the last bucket of a week, 2.5 and 2.6 share bucket 4, 8 is outside the week.
[0.5, 2.5, 2.6, 8].forEach((daysAgo, i) => {
  const createdAt = Math.round(now - daysAgo * DAY);
  dbMod.db.insert(dbMod.oracleDocuments).values({
    id: `growth-${i}-${stamp}`, tenantId: tenantMod.DEFAULT_TENANT_ID, type: 'learning',
    sourceFile: `ψ/memory/growth-${i}.md`, concepts: '[]',
    createdAt, updatedAt: createdAt, indexedAt: createdAt, project: 'growth', createdBy: 'growth-test',
  }).run();
});

function restore(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

afterAll(() => {
  dbMod.db.delete(dbMod.oracleDocuments).where(like(dbMod.oracleDocuments.id, `%${stamp}%`)).run();
  dbMod.closeDb();
  restore('ORACLE_DATA_DIR', saved.dir);
  restore('ORACLE_DB_PATH', saved.db);
  rmSync(root, { recursive: true, force: true });
});

test('growth puts each document in the day it was created', async () => {
  const fetchTenant = tenantMod.createTenantFetch((request) => dashboardRoutes.handle(request));
  const body = await (await fetchTenant(new Request('http://local/api/dashboard/growth?period=week'))).json() as {
    days: number; data: Array<{ date: string; documents: number; searches: number }>;
  };
  expect(body.days).toBe(7);
  expect(body.data.map((row) => row.documents)).toEqual([0, 0, 0, 0, 2, 0, 1]);
  expect(body.data[6].date).toBe(new Date(now - DAY).toISOString().split('T')[0]);
});

test('the per-day count is a range scan on idx_documents_tenant_created', () => {
  const plan = dbMod.sqlite.prepare(
    'EXPLAIN QUERY PLAN SELECT count(*) FROM oracle_documents WHERE tenant_id = ? AND created_at >= ? AND created_at < ?',
  ).all(tenantMod.DEFAULT_TENANT_ID, now - 7 * DAY, now) as Array<{ detail: string }>;
  expect(plan.map((row) => row.detail).join(' ')).toContain('idx_documents_tenant_created');
});
