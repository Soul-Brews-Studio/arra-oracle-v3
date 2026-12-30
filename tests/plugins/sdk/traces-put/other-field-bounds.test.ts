import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());
const row = (s: string, tenant = 'default') => env.all<Record<string, any>>('SELECT * FROM trace_log WHERE session_id = ? AND tenant_id = ?', s, tenant)[0];

test('createdAt, project, scope, durationMs and agentCount outside their bounds are refused', async () => {
  const bad: Array<Record<string, unknown>> = [{ createdAt: 0 }, { createdAt: 1.5 }, { createdAt: '1' }, { project: 5 }, { project: 'p'.repeat(201) }, { scope: 'global' },
    { durationMs: -1 }, { durationMs: 1.5 }, { agentCount: 0 }, { agentCount: 10001 }, { agentCount: 1.5 }];
  for (const extra of bad) await expect(env.traces().put!([{ sessionId: 'z1', query: 'q', ...extra } as never])).rejects.toThrow('trace 0');
  expect(env.count()).toBe(0);
});
