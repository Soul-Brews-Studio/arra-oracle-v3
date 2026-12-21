import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, withTokens, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());
const CUT = Date.now() - 60_000; // writtenBefore: the default rows below are older
const adopt = (items: Array<{ sessionId: string; query: string }>, opts: Record<string, unknown> = {}, tenant: string | null = 'relic', tokens: string | null = 'relic=t') =>
  withTokens(tokens ?? undefined, () => env.inTenant(tenant ?? undefined, () => env.traces().adopt!(items, { writtenBefore: CUT, ...opts } as never)));
const row = (s: string, tenant: string) => env.all<Record<string, any>>('SELECT * FROM trace_log WHERE session_id = ? AND tenant_id = ?', s, tenant)[0];

test('writtenBefore is required, a positive integer, and not in the future', async () => {
  env.seed({ sessionId: 's1' });
  const call = (opts: unknown) => withTokens('relic=t', () => env.inTenant('relic', () => env.traces().adopt!([{ sessionId: 's1', query: 'T' }], opts as never)));
  for (const opts of [undefined, {}, { writtenBefore: 0 }, { writtenBefore: -5 }, { writtenBefore: 1.5 }, { writtenBefore: '1700000000000' }, { writtenBefore: Date.now() + 60_000 }]) {
    await expect(call(opts)).rejects.toThrow('writtenBefore');
  }
  await expect(call({ writtenBefore: CUT, project: 5 })).rejects.toThrow('project');
  expect(row('s1', 'default')).toBeDefined();
});
