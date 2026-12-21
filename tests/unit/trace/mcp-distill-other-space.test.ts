// oracle_trace_distill only distills a trace in the caller's space, like POST /api/traces/<id>/distill (#3369).
import { expect, test } from 'bun:test';
import { runWithTenant, seedTrace, tenantOf, dbMod, toolJson } from '@tests/_support/trace-db-kit.ts';
const { handleOracleTraceDistill } = await import('@/tools/oracle.ts');
const { eq } = await import('drizzle-orm');

seedTrace('blue-1', 'blue-river');
const status = () => dbMod.db.select().from(dbMod.traceLog).where(eq(dbMod.traceLog.traceId, 'blue-1')).get()?.status;

test('a cedar caller distilling a blue-river trace gets not_found and changes nothing', async () => {
  const answer = await runWithTenant('cedar', () => handleOracleTraceDistill({ traceId: 'blue-1', awakening: 'x' }));
  expect(answer.isError).toBe(true);
  expect(toolJson(answer)).toMatchObject({ success: false, status: 'not_found' });
  expect(status()).toBe('raw');
  expect(tenantOf('blue-1')).toBe('blue-river');
});

test('the owner space can distill it', async () => {
  const answer = await runWithTenant('blue-river', () => handleOracleTraceDistill({ traceId: 'blue-1', awakening: 'x', promoteToLearning: false }));
  expect(toolJson(answer)).toMatchObject({ success: true, status: 'distilled' });
  expect(status()).toBe('distilled');
});
