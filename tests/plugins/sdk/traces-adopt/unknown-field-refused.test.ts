import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, withTokens, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());
const CUT = Date.now() - 60_000; // writtenBefore: the default rows below are older
const adopt = (items: Array<{ sessionId: string; query: string }>, opts: Record<string, unknown> = {}, tenant: string | null = 'relic', tokens: string | null = 'relic=t') =>
  withTokens(tokens ?? undefined, () => env.inTenant(tenant ?? undefined, () => env.traces().adopt!(items, { writtenBefore: CUT, ...opts } as never)));
const row = (s: string, tenant: string) => env.all<Record<string, any>>('SELECT * FROM trace_log WHERE session_id = ? AND tenant_id = ?', s, tenant)[0];

test('an item with any key but sessionId and query is refused (createdBy, tenantId, ...); nothing moves', async () => {
  env.seed({ sessionId: 's1' });
  for (const key of ['createdBy', 'tenantId', 'status', 'traceId', 'project']) {
    await expect(adopt([{ sessionId: 's1', query: 'T', [key]: 'x' } as never])).rejects.toThrow(`unknown field "${key}"`);
  }
  await expect(adopt([{ sessionId: 's1', query: '' }])).rejects.toThrow('query');
  await expect(adopt([{ sessionId: 's1', query: 'a\nb' }])).rejects.toThrow('query');
  await expect(adopt([{ sessionId: 's1', query: 'T' }, { sessionId: 's1', query: 'U' }])).rejects.toThrow('twice');
  expect(row('s1', 'default')).toBeDefined();
});
