import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());

test('limit 1..500 and offset 0..100000 are integers; paging reports total and hasMore', async () => {
  const t = env.traces();
  await t.put!(Array.from({ length: 5 }, (_, i) => ({ sessionId: `s${i}`, query: `q${i}`, createdAt: 1_700_000_000_000 + i })));
  const page = await t.list!({ limit: 2, offset: 0 });
  expect([page.traces.length, page.total, page.hasMore]).toEqual([2, 5, true]);
  expect(page.traces.map((r) => r.sessionId)).toEqual(['s4', 's3']); // newest first
  expect((await t.list!({ limit: 2, offset: 4 })).hasMore).toBe(false);
  for (const bad of [{ limit: 0 }, { limit: 501 }, { limit: 1.5 }, { limit: '5' }, { offset: -1 }, { offset: 100001 }, { offset: 0.5 }]) {
    await expect(t.list!(bad as never)).rejects.toThrow('host.traces.list');
  }
});
