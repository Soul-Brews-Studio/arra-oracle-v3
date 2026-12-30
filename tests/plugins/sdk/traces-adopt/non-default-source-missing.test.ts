import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, withTokens, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());
const CUT = Date.now() - 60_000; // writtenBefore: the default rows below are older
const adopt = (items: Array<{ sessionId: string; query: string }>, opts: Record<string, unknown> = {}, tenant: string | null = 'relic', tokens: string | null = 'relic=t') =>
  withTokens(tokens ?? undefined, () => env.inTenant(tenant ?? undefined, () => env.traces().adopt!(items, { writtenBefore: CUT, ...opts } as never)));
const row = (s: string, tenant: string) => env.all<Record<string, any>>('SELECT * FROM trace_log WHERE session_id = ? AND tenant_id = ?', s, tenant)[0];

test('only the default space is a source: a session trace in another space is missing', async () => {
  env.seed({ sessionId: 's1', tenant: 'acme' });
  const out = await adopt([{ sessionId: 's1', query: 'T' }]);
  expect(out.missing).toEqual(['s1']);
  expect(row('s1', 'acme')).toMatchObject({ created_by: null });
  expect(row('s1', 'relic')).toBeUndefined();
});
