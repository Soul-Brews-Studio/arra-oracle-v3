import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, withTokens, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());
const CUT = Date.now() - 60_000; // writtenBefore: the default rows below are older
const adopt = (items: Array<{ sessionId: string; query: string }>, opts: Record<string, unknown> = {}, tenant: string | null = 'relic', tokens: string | null = 'relic=t') =>
  withTokens(tokens ?? undefined, () => env.inTenant(tenant ?? undefined, () => env.traces().adopt!(items, { writtenBefore: CUT, ...opts } as never)));
const row = (s: string, tenant: string) => env.all<Record<string, any>>('SELECT * FROM trace_log WHERE session_id = ? AND tenant_id = ?', s, tenant)[0];

test('an unowned default session trace moves to the relic space: id, created_at, files kept; query becomes the title', async () => {
  const id = env.seed({ sessionId: 's1', query: 'first ask: please do X', project: 'p', createdAt: 1_700_000_111_111 });
  const out = await adopt([{ sessionId: 's1', query: ' Session title ' }]);
  expect(out).toEqual({ moved: { s1: id }, already: [], missing: [], refused: [] });
  expect(row('s1', 'default')).toBeUndefined();
  expect(row('s1', 'relic')).toMatchObject({ trace_id: id, created_by: 'plugin:relic', query: 'Session title', created_at: 1_700_000_111_111, project: 'p', query_type: 'session', found_files: '[{"path":"a.md","type":"other"}]' });
  expect(row('s1', 'relic').updated_at).toBeGreaterThan(1_700_000_000_000);
  expect(env.count()).toBe(1); // nothing copied, nothing deleted
});
