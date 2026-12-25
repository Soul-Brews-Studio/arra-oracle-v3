import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, withTokens, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());
const CUT = Date.now() - 60_000; // writtenBefore: the default rows below are older
const adopt = (items: Array<{ sessionId: string; query: string }>, opts: Record<string, unknown> = {}, tenant: string | null = 'relic', tokens: string | null = 'relic=t') =>
  withTokens(tokens ?? undefined, () => env.inTenant(tenant ?? undefined, () => env.traces().adopt!(items, { writtenBefore: CUT, ...opts } as never)));
const row = (s: string, tenant: string) => env.all<Record<string, any>>('SELECT * FROM trace_log WHERE session_id = ? AND tenant_id = ?', s, tenant)[0];

test('a NULL-owner default row updated after writtenBefore is missing and untouched (a person or core is still writing it)', async () => {
  const id = env.seed({ sessionId: 's1', updatedAt: CUT + 1000 });
  const out = await adopt([{ sessionId: 's1', query: 'T' }]);
  expect(out.missing).toEqual(['s1']);
  expect(row('s1', 'default')).toMatchObject({ trace_id: id, created_by: null, updated_at: CUT + 1000 });
  expect((await adopt([{ sessionId: 's1', query: 'T' }], { writtenBefore: CUT + 1000 })).moved).toEqual({ s1: id });
});
