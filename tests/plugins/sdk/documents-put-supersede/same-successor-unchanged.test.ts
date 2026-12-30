import { afterAll, beforeAll, expect, test } from 'bun:test';
import { LONG, openSupEnv, type SupEnv } from './_env.ts';

let env: SupEnv;
beforeAll(async () => { env = await openSupEnv(); });
afterAll(() => env.close());
void LONG;

test('the same put again is idempotent: superseded stays empty, one supersede_log row, no second event', async () => {
  await env.put([{ id: 'v1', type: 'memory', content: '1' }]);
  const doc = { id: 'v2', type: 'memory', content: '2', supersedes: 'v1' };
  expect((await env.put([doc])).superseded).toEqual(['plugin_relic_v1']);
  const again = await env.put([doc]);
  expect(again).toMatchObject({ superseded: [], errors: [] });
  expect(again.refused).toEqual([]);
  expect(env.count("SELECT COUNT(*) AS n FROM supersede_log WHERE old_id = 'plugin_relic_v1'")).toBe(1);
});
