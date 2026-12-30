import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());

test('sessionIds and project narrow the list; bad ids are refused; more than 500 are refused', async () => {
  const t = env.traces();
  await t.put!([{ sessionId: 'a', query: 'A', project: 'p1' }, { sessionId: 'b', query: 'B', project: 'p2' }, { sessionId: 'c', query: 'C', project: 'p1' }]);
  expect((await t.list!({ sessionIds: ['a', 'c', 'zzz'] })).traces.map((r) => r.sessionId).sort()).toEqual(['a', 'c']);
  expect((await t.list!({ project: 'p1' })).total).toBe(2);
  expect((await t.list!({ sessionIds: [] })).total).toBe(0);
  await expect(t.list!({ sessionIds: ["a' OR 1=1 --"] })).rejects.toThrow('sessionIds');
  await expect(t.list!({ sessionIds: Array.from({ length: 501 }, (_, i) => `s${i}`) })).rejects.toThrow('sessionIds');
  await expect(t.list!({ project: 5 as never })).rejects.toThrow('project');
});
