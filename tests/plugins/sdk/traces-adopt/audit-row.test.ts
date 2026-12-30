import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, withTokens, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());
const CUT = Date.now() - 60_000; // writtenBefore: the default rows below are older
const adopt = (items: Array<{ sessionId: string; query: string }>, opts: Record<string, unknown> = {}, tenant: string | null = 'relic', tokens: string | null = 'relic=t') =>
  withTokens(tokens ?? undefined, () => env.inTenant(tenant ?? undefined, () => env.traces().adopt!(items, { writtenBefore: CUT, ...opts } as never)));
const row = (s: string, tenant: string) => env.all<Record<string, any>>('SELECT * FROM trace_log WHERE session_id = ? AND tenant_id = ?', s, tenant)[0];

test('a move leaves one audit row: who plugin:relic, the trace ids, no query text old or new', async () => {
  const a = env.seed({ sessionId: 's1', query: 'OLD-FIRST-ASK-SECRET' }); const b = env.seed({ sessionId: 's2', query: 'OLD-TWO' });
  await adopt([{ sessionId: 's1', query: 'NEW-TITLE-SECRET' }, { sessionId: 's2', query: 'T2' }, { sessionId: 'nope', query: 'T3' }]);
  const rows = env.all<{ who: string; what: string }>("SELECT who, what FROM audit_log WHERE who = 'plugin:relic'");
  expect(rows.length).toBe(1);
  expect(JSON.parse(rows[0].what)).toEqual({ action: 'traces.adopt', from: 'default', to: 'relic', moved: 2, traceIds: [a, b] });
  expect(env.all<{ what: string }>('SELECT what FROM audit_log').map((r) => r.what).join('')).not.toMatch(/SECRET|OLD-TWO|NEW-TITLE/);
  await adopt([{ sessionId: 'nope', query: 'T' }]);
  expect(env.count("SELECT COUNT(*) AS n FROM audit_log WHERE who = 'plugin:relic'")).toBe(1); // nothing moved, no row
});
