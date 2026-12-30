// A trace an earlier build stored under another case of the space id is the space's own: listed, read by id, and not another space's (#3388).
import { expect, test } from 'bun:test';
import { dbMod, runWithTenant, seedTrace } from '@tests/_support/trace-db-kit.ts';

const { getTenantTrace, listTenantTraces } = await import('@/trace/tenant-scope.ts');

test('blue lists and opens the trace stored as Blue; cedar does neither', () => {
  seedTrace('trace-old-case', 'Blue');
  seedTrace('trace-new-case', 'blue');
  dbMod.forgetSpaceSpellingsForTests?.();
  const listed = (tenant: string) => runWithTenant(tenant, () => listTenantTraces({}).traces.map((trace) => trace.traceId).sort());
  expect(listed('blue')).toEqual(['trace-new-case', 'trace-old-case']);
  expect(listed('BLUE')).toEqual(['trace-new-case', 'trace-old-case']);
  expect(runWithTenant('blue', () => getTenantTrace('trace-old-case'))?.traceId).toBe('trace-old-case');
  expect(listed('cedar')).toEqual([]);
  expect(runWithTenant('cedar', () => getTenantTrace('trace-old-case'))).toBeNull();
});
