import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());

test('without a traces need there is no host.traces', async () => {
  const { createHost } = await import('@/plugins/sdk/host.ts');
  expect(createHost({ name: 'relic', version: '1', dir: '/p', config: {}, host: { needs: ['documents'] } }).traces).toBeUndefined();
});
