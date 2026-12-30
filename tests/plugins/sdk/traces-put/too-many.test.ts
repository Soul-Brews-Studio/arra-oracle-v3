import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());
const row = (s: string, tenant = 'default') => env.all<Record<string, any>>('SELECT * FROM trace_log WHERE session_id = ? AND tenant_id = ?', s, tenant)[0];

test('501 traces in a call are refused, 500 are fine, an empty or non-array call is refused', async () => {
  const mk = (n: number) => Array.from({ length: n }, (_, i) => ({ sessionId: `s${i}`, query: `q${i}` }));
  await expect(env.traces().put!(mk(501))).rejects.toThrow('up to 500');
  expect(env.count()).toBe(0);
  await expect(env.traces().put!([])).rejects.toThrow('non-empty');
  await expect(env.traces().put!('x' as never)).rejects.toThrow('array');
  expect((await env.traces().put!(mk(500))).created.length).toBe(500);
});
