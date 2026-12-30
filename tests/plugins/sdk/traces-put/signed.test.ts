import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());
const row = (s: string, tenant = 'default') => env.all<Record<string, any>>('SELECT * FROM trace_log WHERE session_id = ? AND tenant_id = ?', s, tenant)[0];

test('a put stores a session trace owned by plugin:relic, title only, in the active space', async () => {
  const out = await env.inTenant('relic', () => env.traces().put!([{ sessionId: 's1', query: '  Fix the thing ', project: 'p', foundFiles: [{ path: 'a.md', type: 'learning', confidence: 'high' }] }]));
  expect(out.created).toEqual(['s1']);
  const r = row('s1', 'relic');
  expect(out.ids.s1).toBe(r.trace_id);
  expect(r).toMatchObject({ created_by: 'plugin:relic', query_type: 'session', query: 'Fix the thing', status: 'raw', file_count: 1, agent_count: 1, scope: 'project', project: 'p', depth: 0, parent_trace_id: null, child_trace_ids: '[]' });
  expect(row('s1', 'default')).toBeUndefined();
});
