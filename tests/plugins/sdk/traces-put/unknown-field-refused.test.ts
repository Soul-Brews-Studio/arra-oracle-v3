import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());
const row = (s: string, tenant = 'default') => env.all<Record<string, any>>('SELECT * FROM trace_log WHERE session_id = ? AND tenant_id = ?', s, tenant)[0];

test('createdBy, tenantId, tenant, queryType, status and traceId are refused by name; nothing is written', async () => {
  for (const key of ['createdBy', 'tenantId', 'tenant', 'queryType', 'status', 'traceId']) {
    await expect(env.traces().put!([{ sessionId: 'k1', query: 'ok' }, { sessionId: 'k2', query: 'bad', [key]: 'plugin:evil' } as never])).rejects.toThrow(`trace 1: unknown field "${key}"`);
  }
  expect(env.count()).toBe(0);
});
