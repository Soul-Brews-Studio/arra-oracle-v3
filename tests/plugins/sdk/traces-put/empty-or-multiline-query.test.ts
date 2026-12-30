import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());
const row = (s: string, tenant = 'default') => env.all<Record<string, any>>('SELECT * FROM trace_log WHERE session_id = ? AND tenant_id = ?', s, tenant)[0];

test('an empty, over-long, control-character or multi-line query is refused; nothing is written', async () => {
  for (const query of ['', '   ', 'a'.repeat(501), 'two\nlines', 'tab\there', 'nul\u0000', 'del\u007f', 5 as never]) {
    await expect(env.traces().put!([{ sessionId: 'q1', query }])).rejects.toThrow('query');
  }
  expect(env.count()).toBe(0);
  await env.traces().put!([{ sessionId: 'q2', query: 'a'.repeat(500) }]);
  expect(env.count()).toBe(1);
});
