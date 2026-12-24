import { afterAll, expect, test } from 'bun:test';
import { inArray } from 'drizzle-orm';
import { db, oracleDocuments } from '@/db/index.ts';
import { createTenantFetch, TENANT_HEADER } from '@/middleware/tenant.ts';
import { createRoutes } from '@/routes/health/routes.gen.ts';

// GET /api/stats?space= is one source of the caller's notes (this server's own, or one hub's), never of another space's.
const stamp = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const mine = `mine-${stamp}`, hers = `hers-${stamp}`, hub = `hub:one-source-${stamp.slice(-6)}`;
const rows = [
  { id: `own-${stamp}`, tenantId: mine, type: 'learning', origin: null },
  { id: `from-hub-${stamp}`, tenantId: mine, type: 'retro', origin: hub },
  { id: `other-own-${stamp}`, tenantId: hers, type: `kept-${stamp}`, origin: null },
  { id: `other-from-hub-${stamp}`, tenantId: hers, type: `kept-${stamp}`, origin: hub },
];
for (const row of rows) {
  db.insert(oracleDocuments).values({ ...row, sourceFile: `ψ/memory/learnings/${row.id}.md`, concepts: '[]', createdAt: 1, updatedAt: 1, indexedAt: 1 }).run();
}
afterAll(() => { db.delete(oracleDocuments).where(inArray(oracleDocuments.id, rows.map(({ id }) => id))).run(); });

const app = createRoutes({ vectorHealth: async () => ({ status: 'ok', engines: [], checked_at: '2026-06-16T00:00:00.000Z' }) });
const ask = async (source: string, tenant?: string): Promise<Record<string, any>> =>
  (await createTenantFetch((request) => app.handle(request))(new Request(`http://local/api/stats?space=${source}`, { headers: tenant ? { [TENANT_HEADER]: tenant } : {} }))).json() as any;

test("a named space: this server's own notes are its own, and so are a hub's", async () => {
  expect(await ask('self', mine)).toMatchObject({ total: 1, total_docs: 1, by_type: { learning: 1 }, tenant: { id: mine } });
  expect(await ask(hub, mine)).toMatchObject({ total: 1, total_docs: 1, by_type: { retro: 1 }, tenant: { id: mine } });
});

test("nobody named: the default space's, and no kind of note that only another space has", async () => {
  for (const source of ['self', hub]) {
    const answer = await ask(source), whole = await (await createTenantFetch((request) => app.handle(request))(new Request('http://local/api/stats'))).json() as any;
    expect(answer.tenant).toEqual({ id: 'default', scope: 'tenant_id' });
    expect(Object.keys(answer.by_type)).not.toContain(`kept-${stamp}`);
    expect(answer.total).toBeLessThanOrEqual(whole.total);
  }
});
