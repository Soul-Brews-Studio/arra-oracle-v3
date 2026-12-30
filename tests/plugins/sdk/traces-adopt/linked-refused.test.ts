import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, withTokens, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());
const CUT = Date.now() - 60_000; // writtenBefore: the default rows below are older
const adopt = (items: Array<{ sessionId: string; query: string }>, opts: Record<string, unknown> = {}, tenant: string | null = 'relic', tokens: string | null = 'relic=t') =>
  withTokens(tokens ?? undefined, () => env.inTenant(tenant ?? undefined, () => env.traces().adopt!(items, { writtenBefore: CUT, ...opts } as never)));
const row = (s: string, tenant: string) => env.all<Record<string, any>>('SELECT * FROM trace_log WHERE session_id = ? AND tenant_id = ?', s, tenant)[0];

test('a trace with links, a parent, children, a successor, a distilled learning, an awakening, another status, or pointed at by another is refused', async () => {
  const cases: Array<[string, Parameters<typeof env.seed>[0]]> = [
    ['l-parent', { sessionId: 'l-parent', parent: 'x' }], ['l-prev', { sessionId: 'l-prev', prev: 'x' }], ['l-next', { sessionId: 'l-next', next: 'x' }],
    ['l-kids', { sessionId: 'l-kids', children: '["k"]' }], ['l-dist', { sessionId: 'l-dist', distilledTo: 'L' }], ['l-awake', { sessionId: 'l-awake', awakening: 'a' }],
    ['l-status', { sessionId: 'l-status', status: 'distilled' }],
  ];
  for (const [, c] of cases) env.seed(c);
  const pointed = env.seed({ sessionId: 'l-pointed' });
  env.seed({ sessionId: null, type: 'general', parent: pointed });
  const pointedByChild = env.seed({ sessionId: 'l-child-list' });
  env.seed({ sessionId: null, type: 'general', children: `["${pointedByChild}"]` });
  const ids = [...cases.map(([s]) => s), 'l-pointed', 'l-child-list'];
  const out = await adopt(ids.map((sessionId) => ({ sessionId, query: 'T' })));
  expect(out.moved).toEqual({});
  expect(out.refused).toEqual(ids.map((sessionId) => ({ sessionId, reason: 'linked' })));
  expect(env.count("SELECT COUNT(*) AS n FROM trace_log WHERE tenant_id = 'relic'")).toBe(0);
});
