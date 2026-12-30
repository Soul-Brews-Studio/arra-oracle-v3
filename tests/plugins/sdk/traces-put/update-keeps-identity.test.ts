import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());
const row = (s: string, tenant = 'default') => env.all<Record<string, any>>('SELECT * FROM trace_log WHERE session_id = ? AND tenant_id = ?', s, tenant)[0];

test('a changed title updates in place: trace id, created_at, status, links and distilled fields stay', async () => {
  const t = env.traces();
  const first = await t.put!([{ sessionId: 'u1', query: 'v1', createdAt: 1_700_000_000_000 }]);
  env.dbMod.sqlite.run("UPDATE trace_log SET child_trace_ids = '[\"x\"]', status = 'distilled', distilled_to_id = 'L1' WHERE session_id = 'u1'");
  const second = await t.put!([{ sessionId: 'u1', query: 'v2', durationMs: 5, agentCount: 3, foundFiles: [{ path: 'b.md', type: 'other' }] }]);
  expect(second.updated).toEqual(['u1']);
  expect(second.ids.u1).toBe(first.ids.u1);
  expect(row('u1')).toMatchObject({ query: 'v2', duration_ms: 5, agent_count: 3, file_count: 1, created_at: 1_700_000_000_000, status: 'distilled', child_trace_ids: '["x"]', distilled_to_id: 'L1' });
  expect(env.count()).toBe(1);
});
