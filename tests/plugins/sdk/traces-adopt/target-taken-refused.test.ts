import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, withTokens, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());
const CUT = Date.now() - 60_000; // writtenBefore: the default rows below are older
const adopt = (items: Array<{ sessionId: string; query: string }>, opts: Record<string, unknown> = {}, tenant: string | null = 'relic', tokens: string | null = 'relic=t') =>
  withTokens(tokens ?? undefined, () => env.inTenant(tenant ?? undefined, () => env.traces().adopt!(items, { writtenBefore: CUT, ...opts } as never)));
const row = (s: string, tenant: string) => env.all<Record<string, any>>('SELECT * FROM trace_log WHERE session_id = ? AND tenant_id = ?', s, tenant)[0];

test('a session id already used in the relic space by core, a person or another plugin is refused as taken', async () => {
  env.seed({ sessionId: 's1' }); env.seed({ sessionId: 's2' }); env.seed({ sessionId: 's3' });
  env.seed({ sessionId: 's1', tenant: 'relic', by: null }); env.seed({ sessionId: 's2', tenant: 'relic', by: 'plugin:other' }); env.seed({ sessionId: 's3', tenant: 'relic', by: 'plugin:relic', type: 'general' });
  const out = await adopt(['s1', 's2', 's3'].map((sessionId) => ({ sessionId, query: 'T' })));
  expect(out.moved).toEqual({});
  expect(out.refused.map((r) => r.reason)).toEqual(['taken in relic', 'taken in relic', 'taken in relic']);
  expect(env.count("SELECT COUNT(*) AS n FROM trace_log WHERE tenant_id = 'default'")).toBe(3);
});
