// #3313: GET /api/oracles with no tenant header ran its aggregates over every tenant, so another tenant's project
// names, counts and oracle identities came back even with per-tenant tokens set. No header reads the default tenant.
import { afterAll, afterEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db, learnLog, oracleDocuments } from '@/db/index.ts';
import { createTenantFetch } from '@/middleware/tenant.ts';
import { createRoutes as createHealthRoutes } from '@/routes/health/routes.gen.ts';

const stamp = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const now = Date.now();
const rows = [
  { id: `oracles-self-${stamp}`, tenantId: 'default', project: `self-project-${stamp}`, source: `self-oracle-${stamp}` },
  { id: `oracles-cedar-${stamp}`, tenantId: 'cedar', project: `cedar-project-${stamp}`, source: `cedar-oracle-${stamp}` },
];
for (const row of rows) {
  db.insert(oracleDocuments).values({
    id: row.id, tenantId: row.tenantId, project: row.project, type: 'learning', sourceFile: `ψ/memory/${row.id}.md`,
    concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now,
  }).run();
  db.insert(learnLog).values({ documentId: row.id, tenantId: row.tenantId, source: row.source, concepts: '[]', createdAt: now }).run();
}

const saved = process.env.ORACLE_TENANT_TOKENS;
afterEach(() => { if (saved === undefined) delete process.env.ORACLE_TENANT_TOKENS; else process.env.ORACLE_TENANT_TOKENS = saved; });
afterAll(() => {
  for (const row of rows) {
    db.delete(learnLog).where(eq(learnLog.documentId, row.id)).run();
    db.delete(oracleDocuments).where(eq(oracleDocuments.id, row.id)).run();
  }
});

test('no tenant header: GET /api/oracles shows no other tenant\'s project or identity', async () => {
  process.env.ORACLE_TENANT_TOKENS = 'cedar=cedar-token';
  const app = createHealthRoutes({ vectorHealth: async () => ({ status: 'ok', engines: [], checked_at: '2026-12-21T00:00:00.000Z' }) });
  const res = await createTenantFetch((request) => app.handle(request))(new Request('http://local/api/oracles?hours=1'));
  const body = await res.json() as { projects: Array<{ project: string }>; identities: Array<{ oracle_name: string }> };
  expect(res.status).toBe(200);
  const projects = body.projects.map((item) => item.project);
  const names = body.identities.map((item) => item.oracle_name);
  expect(projects).toContain(rows[0].project);
  expect(names).toContain(rows[0].source);
  expect(projects).not.toContain(rows[1].project);
  expect(names).not.toContain(rows[1].source);
});
