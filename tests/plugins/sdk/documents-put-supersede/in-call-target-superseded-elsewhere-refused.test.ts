import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSupEnv, type SupEnv } from './_env.ts';

let env: SupEnv;
beforeAll(async () => { env = await openSupEnv(); });
afterAll(() => env.close());

test('a target that is in the call but already superseded elsewhere is refused, not skipped', async () => {
  await env.put([{ id: 'a', type: 'memory', content: 'a' }]);
  await env.put([{ id: 'x', type: 'memory', content: 'x', supersedes: 'a' }]);
  await expect(env.put([{ id: 'a', type: 'memory', content: 'a' }, { id: 'c', type: 'memory', content: 'c', supersedes: 'a' }])).rejects.toThrow('already superseded by plugin_relic_x; supersede that one');
  expect(env.doc('plugin_relic_c')).toBeUndefined();
  expect(env.doc('plugin_relic_a')!.superseded_by).toBe('plugin_relic_x');
});
