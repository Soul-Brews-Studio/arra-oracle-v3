// oracle_trace accepts foundResonance and sessionId, and oracle_trace_get gives them back (#3369 e).
import { expect, test } from 'bun:test';
import { toolJson } from '@tests/_support/trace-db-kit.ts';
const { traceToolDef, handleTrace, handleTraceGet } = await import('@/tools/trace.ts');

test('the oracle_trace schema lists foundResonance (string array) and sessionId (string)', () => {
  const props = traceToolDef.inputSchema.properties;
  expect(props.foundResonance).toMatchObject({ type: 'array', items: { type: 'string' } });
  expect(props.sessionId).toMatchObject({ type: 'string' });
});

test('the values round-trip through handleTrace and handleTraceGet', async () => {
  const { trace_id } = toolJson(await handleTrace({ query: 'q', sessionId: 's-1', foundResonance: ['r.md'] }));
  const got = toolJson(await handleTraceGet({ traceId: trace_id }));
  expect(got.session_id).toBe('s-1');
  expect(got.found_resonance).toEqual(['r.md']);
});
