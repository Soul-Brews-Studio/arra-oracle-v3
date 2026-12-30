import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, withTokens, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());

test('a space named like an Object.prototype member (toString) has no token of its own', async () => {
  env.seed({ sessionId: 's1' });
  await expect(withTokens('relic=t', () => env.inTenant('toString', () => env.traces().adopt!([{ sessionId: 's1', query: 'T' }], { writtenBefore: Date.now() - 60_000 })))).rejects.toThrow('own token');
  expect(env.all('SELECT 1 FROM trace_log WHERE session_id = ? AND tenant_id = ?', 's1', 'default').length).toBe(1);
});
