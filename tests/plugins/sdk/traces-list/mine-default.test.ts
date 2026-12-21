import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());

test('list is this plugin\'s own by default; mine:false adds the space\'s other session traces', async () => {
  await env.traces().put!([{ sessionId: 'm1', query: 'mine' }]);
  await env.traces(['traces'], 'other').put!([{ sessionId: 'm2', query: 'theirs' }]);
  env.seed({ sessionId: 'm3', query: 'core', by: null });
  const t = env.traces();
  expect((await t.list!()).traces.map((r) => r.sessionId)).toEqual(['m1']);
  const all = await t.list!({ mine: false });
  expect(all.total).toBe(3);
  expect(all.traces.map((r) => r.createdBy).sort()).toEqual([null, 'plugin:other', 'plugin:relic']);
});
