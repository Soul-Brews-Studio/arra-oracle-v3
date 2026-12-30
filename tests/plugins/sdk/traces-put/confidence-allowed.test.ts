import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());
const row = (s: string, tenant = 'default') => env.all<Record<string, any>>('SELECT * FROM trace_log WHERE session_id = ? AND tenant_id = ?', s, tenant)[0];

test('high, medium and low confidence are stored; another word is refused', async () => {
  const files = (['high', 'medium', 'low'] as const).map((confidence) => ({ path: `${confidence}.md`, type: 'retro' as const, matchReason: 'm', confidence }));
  await env.traces().put!([{ sessionId: 'c1', query: 'q', foundFiles: files }]);
  expect(JSON.parse(row('c1').found_files)).toEqual(files);
  await expect(env.traces().put!([{ sessionId: 'c2', query: 'q', foundFiles: [{ path: 'a', type: 'other', confidence: 'certain' as never }] }])).rejects.toThrow('confidence');
});
