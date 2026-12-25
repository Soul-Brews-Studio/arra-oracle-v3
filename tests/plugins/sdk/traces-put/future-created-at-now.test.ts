import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());
const row = (s: string, tenant = 'default') => env.all<Record<string, any>>('SELECT * FROM trace_log WHERE session_id = ? AND tenant_id = ?', s, tenant)[0];

test('a future createdAt becomes now', async () => {
  const before = Date.now();
  await env.traces().put!([{ sessionId: 'f1', query: 'future', createdAt: before + 86_400_000 }]);
  expect(row('f1').created_at).toBeGreaterThanOrEqual(before);
  expect(row('f1').created_at).toBeLessThanOrEqual(Date.now());
});
