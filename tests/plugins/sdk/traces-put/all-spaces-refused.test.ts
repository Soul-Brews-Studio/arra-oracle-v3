import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());
const row = (s: string, tenant = 'default') => env.all<Record<string, any>>('SELECT * FROM trace_log WHERE session_id = ? AND tenant_id = ?', s, tenant)[0];

test('a put under an all-spaces request throws and writes nothing', async () => {
  await expect(env.allSpaces(() => env.traces().put!([{ sessionId: 'a1', query: 'x' }]))).rejects.toThrow('refused under an all-spaces request');
  expect(env.count()).toBe(0);
});
