import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, withTokens, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());
const CUT = Date.now() - 60_000; // writtenBefore: the default rows below are older
const adopt = (items: Array<{ sessionId: string; query: string }>, opts: Record<string, unknown> = {}, tenant: string | null = 'relic', tokens: string | null = 'relic=t') =>
  withTokens(tokens ?? undefined, () => env.inTenant(tenant ?? undefined, () => env.traces().adopt!(items, { writtenBefore: CUT, ...opts } as never)));
const row = (s: string, tenant: string) => env.all<Record<string, any>>('SELECT * FROM trace_log WHERE session_id = ? AND tenant_id = ?', s, tenant)[0];

test('a second adopt of the same sessions changes nothing and reports already', async () => {
  env.seed({ sessionId: 's1' });
  await adopt([{ sessionId: 's1', query: 'T' }]);
  const before = row('s1', 'relic');
  const again = await adopt([{ sessionId: 's1', query: 'T2' }]);
  expect(again).toEqual({ moved: {}, already: ['s1'], missing: [], refused: [] });
  expect(row('s1', 'relic')).toEqual(before);
  expect(env.count("SELECT COUNT(*) AS n FROM audit_log WHERE who = 'plugin:relic'")).toBe(1);
});
