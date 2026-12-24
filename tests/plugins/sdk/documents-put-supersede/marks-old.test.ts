import { afterAll, beforeAll, expect, test } from 'bun:test';
import { LONG, openSupEnv, type SupEnv } from './_env.ts';

let env: SupEnv;
beforeAll(async () => { env = await openSupEnv(); });
afterAll(() => env.close());
void LONG;

test('a document that supersedes an older one marks it: superseded_by, at, reason; the old row is kept', async () => {
  await env.put([{ id: 'v1', type: 'memory', content: 'first version' }]);
  const out = await env.put([{ id: 'v2', type: 'memory', content: 'second version', supersedes: 'v1', supersedeReason: 'edited' }]);
  expect(out).toMatchObject({ ids: ['plugin_relic_v2'], superseded: ['plugin_relic_v1'], errors: [] });
  expect(env.doc('plugin_relic_v1')).toMatchObject({ superseded_by: 'plugin_relic_v2', superseded_reason: 'edited' });
  expect(env.doc('plugin_relic_v1')!.superseded_at).toBeGreaterThan(0);
  expect(env.doc('plugin_relic_v2')!.superseded_by).toBeNull();
});
