import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());
const row = (s: string, tenant = 'default') => env.all<Record<string, any>>('SELECT * FROM trace_log WHERE session_id = ? AND tenant_id = ?', s, tenant)[0];

test('a session already held by core, a person, REST or MCP (created_by NULL) is refused and left untouched', async () => {
  env.seed({ sessionId: 'c1', query: 'core own', by: null });
  const out = await env.traces().put!([{ sessionId: 'c1', query: 'takeover' }]);
  expect(out.refused).toEqual(['c1']);
  expect(out.ids).toEqual({});
  expect(row('c1')).toMatchObject({ query: 'core own', created_by: null });
  expect(env.count()).toBe(1);
});
