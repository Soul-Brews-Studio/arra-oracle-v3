// createTrace attaches to a parent only in the same space: another tenant's trace is never edited (#3369).
import { expect, test } from 'bun:test';
import { runWithTenant, seedTrace } from '@tests/_support/trace-db-kit.ts';
const { createTrace, getTrace } = await import('@/trace/store.ts');

seedTrace('blue-parent', 'blue-river');

test('a cedar trace naming a blue-river parent gets no parent, and the parent gains no child', () => {
  const { traceId, depth } = runWithTenant('cedar', () => createTrace({ query: 'q', parentTraceId: 'blue-parent' }));
  expect(depth).toBe(0);
  expect(getTrace(traceId)?.parentTraceId).toBeNull();
  expect(getTrace('blue-parent')?.childTraceIds).toEqual([]);
});

test('in the parent\'s own space the child attaches', () => {
  const { traceId, depth } = runWithTenant('blue-river', () => createTrace({ query: 'q', parentTraceId: 'blue-parent' }));
  expect(depth).toBe(1);
  expect(getTrace('blue-parent')?.childTraceIds).toEqual([traceId]);
});
