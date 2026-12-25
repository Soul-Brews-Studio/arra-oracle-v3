import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());
const row = (s: string, tenant = 'default') => env.all<Record<string, any>>('SELECT * FROM trace_log WHERE session_id = ? AND tenant_id = ?', s, tenant)[0];

test('a sessionId twice in one call is refused before any write; a bad id is refused', async () => {
  await expect(env.traces().put!([{ sessionId: 'd1', query: 'a' }, { sessionId: 'd1', query: 'b' }])).rejects.toThrow('twice');
  for (const sessionId of ['', '-x', 'a b', "a'; DROP TABLE trace_log;--", 'x'.repeat(129)]) await expect(env.traces().put!([{ sessionId, query: 'q' }])).rejects.toThrow('sessionId must match');
  expect(env.count()).toBe(0);
});
