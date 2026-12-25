import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, withTokens, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());
const CUT = Date.now() - 60_000; // writtenBefore: the default rows below are older
const adopt = (items: Array<{ sessionId: string; query: string }>, opts: Record<string, unknown> = {}, tenant: string | null = 'relic', tokens: string | null = 'relic=t') =>
  withTokens(tokens ?? undefined, () => env.inTenant(tenant ?? undefined, () => env.traces().adopt!(items, { writtenBefore: CUT, ...opts } as never)));
const row = (s: string, tenant: string) => env.all<Record<string, any>>('SELECT * FROM trace_log WHERE session_id = ? AND tenant_id = ?', s, tenant)[0];

test('with no tenant, or the default tenant named, adopt throws and moves nothing', async () => {
  const id = env.seed({ sessionId: 's1' });
  await expect(adopt([{ sessionId: 's1', query: 'T' }], {}, null, 'default=t')).rejects.toThrow('non-default space');
  await expect(adopt([{ sessionId: 's1', query: 'T' }], {}, 'default', 'default=t')).rejects.toThrow('non-default space');
  expect(row('s1', 'default')).toMatchObject({ trace_id: id, created_by: null });
});
test('the adopt function itself refuses the default target', async () => {
  const { adoptSessionTraces } = await import('@/trace/session-adopt.ts');
  env.seed({ sessionId: 's2' });
  expect(() => adoptSessionTraces('plugin:relic', 'default', [{ sessionId: 's2', query: 'T' }], { writtenBefore: CUT })).toThrow('default');
});
