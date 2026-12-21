import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());
const row = (s: string, tenant = 'default') => env.all<Record<string, any>>('SELECT * FROM trace_log WHERE session_id = ? AND tenant_id = ?', s, tenant)[0];

test('the same put again changes nothing, not even updated_at', async () => {
  const t = env.traces();
  const item = { sessionId: 'n1', query: 'same', project: 'p', durationMs: 3 };
  await t.put!([item]);
  env.dbMod.sqlite.run("UPDATE trace_log SET updated_at = 1 WHERE session_id = 'n1'");
  const again = await t.put!([item]);
  expect(again.unchanged).toEqual(['n1']);
  expect(again.updated).toEqual([]);
  expect(row('n1').updated_at).toBe(1);
});
