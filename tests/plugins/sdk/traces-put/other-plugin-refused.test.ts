import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());
const row = (s: string, tenant = 'default') => env.all<Record<string, any>>('SELECT * FROM trace_log WHERE session_id = ? AND tenant_id = ?', s, tenant)[0];

test('a session owned by another plugin is refused and left untouched', async () => {
  await env.traces(['traces'], 'other').put!([{ sessionId: 'o1', query: 'theirs' }]);
  const out = await env.traces(['traces'], 'relic').put!([{ sessionId: 'o1', query: 'mine now' }]);
  expect(out.refused).toEqual(['o1']);
  expect(row('o1')).toMatchObject({ query: 'theirs', created_by: 'plugin:other' });
});
