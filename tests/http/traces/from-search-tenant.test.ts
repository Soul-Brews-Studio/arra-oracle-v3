// POST /api/traces/from-search writes in the caller's space: another space cannot read the trace.
import { afterAll, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { call, cleanup, dbMod, postFromSearch } from './_from-search-kit.ts';

afterAll(cleanup);

test('the trace lands in the X-Oracle-Tenant space', async () => {
  const stamp = Math.random().toString(16).slice(2);
  const saved = await postFromSearch({ query: 'tenant search', results: [{ id: 'learning_a' }] }, `space-a-${stamp}`);
  expect(saved.status).toBe(201);
  const id = saved.json!.trace_id as string;
  const row = dbMod.db.select({ tenantId: dbMod.traceLog.tenantId }).from(dbMod.traceLog).where(eq(dbMod.traceLog.traceId, id)).get();
  expect(row?.tenantId).toBe(`space-a-${stamp}`);
  expect((await call(`/api/traces/${id}`, { tenant: `space-a-${stamp}` })).status).toBe(200);
  expect((await call(`/api/traces/${id}`, { tenant: `space-b-${stamp}` })).status).toBe(404);
});
