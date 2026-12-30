import { afterAll, beforeAll, expect, test } from 'bun:test';
import { LONG, openSupEnv, type SupEnv } from './_env.ts';

let env: SupEnv;
beforeAll(async () => { env = await openSupEnv(); });
afterAll(() => env.close());
void LONG;

test('a chain inside one call (v2 supersedes v1, v3 supersedes v2) works', async () => {
  await env.put([{ id: 'v1', type: 'memory', content: '1' }]);
  const out = await env.put([{ id: 'v2', type: 'memory', content: '2', supersedes: 'v1' }, { id: 'v3', type: 'memory', content: '3', supersedes: 'v2' }]);
  expect(out.superseded).toEqual(['plugin_relic_v1', 'plugin_relic_v2']);
  expect([env.doc('plugin_relic_v1')!.superseded_by, env.doc('plugin_relic_v2')!.superseded_by, env.doc('plugin_relic_v3')!.superseded_by]).toEqual(['plugin_relic_v2', 'plugin_relic_v3', null]);
});
