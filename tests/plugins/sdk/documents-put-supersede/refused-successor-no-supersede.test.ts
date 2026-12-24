import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSupEnv, type SupEnv } from './_env.ts';

let env: SupEnv;
beforeAll(async () => { env = await openSupEnv(); });
afterAll(() => env.close());

test('a successor the takeover guard refused supersedes nothing', async () => {
  await env.put([{ id: 'v1', type: 'memory', content: '1' }]);
  await env.put([{ id: 'v2', type: 'memory', content: '2', project: 'p1' }]);
  const out = await env.put([{ id: 'v2', type: 'memory', content: '2', project: 'p2', supersedes: 'v1' }]);
  expect(out.refused).toContain('plugin_relic_v2');
  expect(out.superseded).toEqual([]);
  expect(env.doc('plugin_relic_v1')!.superseded_by).toBeNull();
});
