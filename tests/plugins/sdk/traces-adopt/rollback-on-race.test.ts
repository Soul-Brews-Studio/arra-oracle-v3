import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openTraceEnv, withTokens, type TraceEnv } from '../_traces.ts';

let env: TraceEnv;
beforeAll(async () => { env = await openTraceEnv(); });
afterAll(() => env.close());
const CUT = Date.now() - 60_000; // writtenBefore: the default rows below are older
const adopt = (items: Array<{ sessionId: string; query: string }>, opts: Record<string, unknown> = {}, tenant: string | null = 'relic', tokens: string | null = 'relic=t') =>
  withTokens(tokens ?? undefined, () => env.inTenant(tenant ?? undefined, () => env.traces().adopt!(items, { writtenBefore: CUT, ...opts } as never)));
const row = (s: string, tenant: string) => env.all<Record<string, any>>('SELECT * FROM trace_log WHERE session_id = ? AND tenant_id = ?', s, tenant)[0];

test('a row that changes between the check and the move throws and rolls the whole call back', async () => {
  const { sqlite } = env.dbMod;
  env.seed({ sessionId: 's1' }); env.seed({ sessionId: 's2' });
  // a trigger that makes the UPDATE of s2 touch no row: the race a second process would cause
  sqlite.run("CREATE TRIGGER race BEFORE UPDATE ON trace_log WHEN OLD.session_id = 's2' BEGIN SELECT RAISE(IGNORE); END");
  await expect(adopt([{ sessionId: 's1', query: 'A' }, { sessionId: 's2', query: 'B' }])).rejects.toThrow('changed under the move');
  expect(env.count("SELECT COUNT(*) AS n FROM trace_log WHERE tenant_id = 'relic'")).toBe(0);
  expect(env.count("SELECT COUNT(*) AS n FROM trace_log WHERE tenant_id = 'default' AND created_by IS NULL")).toBe(2);
  expect(env.count("SELECT COUNT(*) AS n FROM audit_log WHERE who = 'plugin:relic'")).toBe(0);
});
