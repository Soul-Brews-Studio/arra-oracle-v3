import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());
const row = (s: string, tenant = 'default') => env.all<Record<string, any>>('SELECT * FROM trace_log WHERE session_id = ? AND tenant_id = ?', s, tenant)[0];

test('the same sessionId in two spaces is two traces; a put reaches only the active space', async () => {
  const t = env.traces();
  await env.inTenant('a', () => t.put!([{ sessionId: 'x', query: 'in a' }]));
  await env.inTenant('b', () => t.put!([{ sessionId: 'x', query: 'in b' }]));
  await env.inTenant('a', () => t.put!([{ sessionId: 'x', query: 'in a again' }]));
  expect([row('x', 'a').query, row('x', 'b').query]).toEqual(['in a again', 'in b']);
  expect(env.count()).toBe(2);
});
