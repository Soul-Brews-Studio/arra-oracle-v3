// oracle_trace over in-process MCP lands in the caller's space, not default (#3369 c).
import { expect, test } from 'bun:test';
import { runWithTenant, tenantOf, toolJson } from '@tests/_support/trace-db-kit.ts';
const { handleTrace } = await import('@/tools/trace.ts');

test('handleTrace inside cedar stores tenant_id cedar; outside any tenant, default', async () => {
  const inCedar = toolJson(await runWithTenant('cedar', () => handleTrace({ query: 'from cedar' })));
  expect(tenantOf(inCedar.trace_id)).toBe('cedar');
  const plain = toolJson(await handleTrace({ query: 'no tenant' }));
  expect(tenantOf(plain.trace_id)).toBe('default');
});
