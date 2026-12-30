import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());
const row = (s: string, tenant = 'default') => env.all<Record<string, any>>('SELECT * FROM trace_log WHERE session_id = ? AND tenant_id = ?', s, tenant)[0];

test('a foundFiles entry with another type, an extra key, or a huge path is refused; nothing is written', async () => {
  const bad = [{ path: 'a', type: 'commit' }, { path: 'a', type: 'other', extra: 1 }, { path: 'x'.repeat(1001), type: 'other' }, { path: '', type: 'other' }, { path: 'a', type: 'other', matchReason: 'x'.repeat(201) }, 'a'];
  for (const f of bad) await expect(env.traces().put!([{ sessionId: 'b1', query: 'q', foundFiles: [f] as never }])).rejects.toThrow('foundFiles[0]');
  await expect(env.traces().put!([{ sessionId: 'b1', query: 'q', foundFiles: Array.from({ length: 501 }, () => ({ path: 'a', type: 'other' as const })) }])).rejects.toThrow('foundFiles');
  expect(env.count()).toBe(0);
});
