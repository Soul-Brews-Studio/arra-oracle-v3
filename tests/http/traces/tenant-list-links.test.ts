// The tenant trace list carries parent/prev/next, so the page can nest children (#3369).
import { expect, test } from 'bun:test';
import { ask } from '@tests/_support/traces-kit.ts';

test('a space list returns parentTraceId, prevTraceId, nextTraceId and depth', async () => {
  const { body } = await ask('/api/traces', { 'x-oracle-tenant': 'blue-river' });
  const child = body.traces.find((t: any) => t.traceId === 'blue-river-child');
  expect(child).toMatchObject({ parentTraceId: 'blue-river-root', prevTraceId: null, nextTraceId: null, depth: 1 });
  expect(body.traces.find((t: any) => t.traceId === 'blue-river-root').parentTraceId).toBeNull();
});
