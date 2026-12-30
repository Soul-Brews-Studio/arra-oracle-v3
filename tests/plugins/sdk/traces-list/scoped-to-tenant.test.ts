import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());

test('list shows only the active space', async () => {
  const t = env.traces();
  await env.inTenant('a', () => t.put!([{ sessionId: 's1', query: 'in a' }]));
  await env.inTenant('b', () => t.put!([{ sessionId: 's1', query: 'in b' }, { sessionId: 's2', query: 'b two' }]));
  const a = await env.inTenant('a', () => t.list!({}));
  expect(a.traces.map((r) => r.query)).toEqual(['in a']);
  expect((await env.inTenant('b', () => t.list!({}))).total).toBe(2);
  expect((await t.list!({})).total).toBe(0); // no tenant = default
});
