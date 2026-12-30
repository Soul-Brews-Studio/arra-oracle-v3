// The MCP trace tools read the active tenant, like REST (#3369): stdio/in-process MCP without a tenant sees default only.
import { expect, test } from 'bun:test';
import { runWithTenant, seedTrace, toolJson } from '@tests/_support/trace-db-kit.ts';
const { handleTraceList, handleTraceGet } = await import('@/tools/trace.ts');

seedTrace('c-1', 'cedar');
seedTrace('b-1', 'blue-river');
seedTrace('d-1', 'default');
const ids = (answer: { traces: Array<{ trace_id: string }> }) => answer.traces.map((t) => t.trace_id).sort();

test('handleTraceList under cedar returns only cedar traces; with no tenant, only default', async () => {
  expect(ids(toolJson(await runWithTenant('cedar', () => handleTraceList({}))))).toEqual(['c-1']);
  expect(ids(toolJson(await handleTraceList({})))).toEqual(['d-1']);
});

test('handleTraceGet of another space\'s trace is not found', async () => {
  await expect(runWithTenant('cedar', () => handleTraceGet({ traceId: 'b-1' }))).rejects.toThrow('not found');
});
