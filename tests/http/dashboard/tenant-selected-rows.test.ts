// The dashboard half of the old tests/http/feed/tenant-isolation.test.ts: the three /api/dashboard routes summarize only the
// selected tenant's rows (the feed half moved with the feed into the plugin Soul-Brews-Studio/arra-feed).
import { afterAll, expect, test } from 'bun:test';
import { inArray, like } from 'drizzle-orm';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const savedDataDir = process.env.ORACLE_DATA_DIR;
const savedDbPath = process.env.ORACLE_DB_PATH;
const savedCountEnv = [process.env.ORACLE_COUNT_WORKER, process.env.ORACLE_DASHBOARD_CONCEPTS_TTL_MS] as const;
const root = mkdtempSync(join(tmpdir(), 'dashboard-tenant-'));
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = join(root, 'oracle.db');
// The summary's concept totals come from the count worker, and its first answer says `counting`. This file checks
// which tenant's rows each total includes, so it counts inline and uncached (src/db/background-count.ts).
process.env.ORACLE_COUNT_WORKER = '0';
process.env.ORACLE_DASHBOARD_CONCEPTS_TTL_MS = '0';

const stamp = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const tenantA = `tenant-dash-a-${stamp}`;
const tenantB = `tenant-dash-b-${stamp}`;
const now = Date.now();

const { createTenantFetch, TENANT_HEADER } = await import('@/middleware/tenant.ts');
const { default: dashboardRoutes } = await import('@/routes/dashboard/routes.gen.ts');
const dbMod = await import('@/db/index.ts');
const { learnLog, oracleDocuments, searchLog } = dbMod;

function tenantRequest(handler: { handle: (request: Request) => Response | Promise<Response> }, tenantId: string, path: string) {
  return createTenantFetch((request) => handler.handle(request))(new Request(`http://local${path}`, {
    headers: { 'content-type': 'application/json', [TENANT_HEADER]: tenantId },
  }));
}

function insertDashboardRows(tenantId: string, id: string, query: string) {
  dbMod.db.insert(oracleDocuments).values({
    id,
    tenantId,
    type: 'learning',
    sourceFile: `ψ/memory/${id}.md`,
    concepts: JSON.stringify([tenantId]),
    createdAt: now,
    updatedAt: now,
    indexedAt: now,
    project: tenantId,
    createdBy: 'tenant-test',
  }).run();
  dbMod.db.insert(searchLog).values({ query, tenantId, mode: 'fts', resultsCount: 1, searchTimeMs: 1, createdAt: now }).run();
  dbMod.db.insert(learnLog).values({ documentId: id, tenantId, patternPreview: query, concepts: '[]', createdAt: now }).run();
}

insertDashboardRows(tenantA, `feed-dashboard-a-${stamp}`, `feed dashboard a ${stamp}`);
insertDashboardRows(tenantB, `feed-dashboard-b-${stamp}`, `feed dashboard b ${stamp}`);

afterAll(() => {
  dbMod.db.delete(oracleDocuments).where(like(oracleDocuments.id, `%${stamp}%`)).run();
  dbMod.db.delete(searchLog).where(like(searchLog.query, `%${stamp}%`)).run();
  dbMod.db.delete(learnLog).where(inArray(learnLog.documentId, [`feed-dashboard-a-${stamp}`, `feed-dashboard-b-${stamp}`])).run();
  dbMod.closeDb();
  rmSync(root, { recursive: true });
  if (savedDataDir === undefined) delete process.env.ORACLE_DATA_DIR;
  else process.env.ORACLE_DATA_DIR = savedDataDir;
  if (savedDbPath === undefined) delete process.env.ORACLE_DB_PATH;
  else process.env.ORACLE_DB_PATH = savedDbPath;
  if (savedCountEnv[0] === undefined) delete process.env.ORACLE_COUNT_WORKER;
  else process.env.ORACLE_COUNT_WORKER = savedCountEnv[0];
  if (savedCountEnv[1] === undefined) delete process.env.ORACLE_DASHBOARD_CONCEPTS_TTL_MS;
  else process.env.ORACLE_DASHBOARD_CONCEPTS_TTL_MS = savedCountEnv[1];
});

test('/api/dashboard routes summarize only the selected tenant', async () => {
  const [summaryRes, activityRes, growthRes] = await Promise.all([
    tenantRequest(dashboardRoutes, tenantA, '/api/dashboard/summary'),
    tenantRequest(dashboardRoutes, tenantA, '/api/dashboard/activity?days=1'),
    tenantRequest(dashboardRoutes, tenantA, '/api/dashboard/growth?period=week'),
  ]);
  const summary = await summaryRes.json() as { documents: { total: number }; concepts: { top: Array<{ name: string }> } };
  const activity = await activityRes.json() as { searches: Array<{ query: string }>; learnings: Array<{ document_id: string }> };
  const growth = await growthRes.json() as { data: Array<{ documents: number; searches: number }> };

  expect(summary.documents.total).toBe(1);
  expect(summary.concepts.top.map((item) => item.name)).toEqual([tenantA]);
  expect(activity.searches.map((item) => item.query)).toContain(`feed dashboard a ${stamp}`);
  expect(activity.searches.map((item) => item.query)).not.toContain(`feed dashboard b ${stamp}`);
  expect(activity.learnings.map((item) => item.document_id)).toEqual([`feed-dashboard-a-${stamp}`]);
  expect(growth.data.reduce((sum, row) => sum + row.documents, 0)).toBe(1);
  expect(growth.data.reduce((sum, row) => sum + row.searches, 0)).toBe(1);
});
