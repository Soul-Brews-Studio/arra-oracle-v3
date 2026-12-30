import { afterAll, beforeAll, expect, test } from 'bun:test';
import { LONG, openSupEnv, type SupEnv } from './_env.ts';

let env: SupEnv;
beforeAll(async () => { env = await openSupEnv(); });
afterAll(() => env.close());
void LONG;

test('a document already superseded by another successor is refused: supersede that one', async () => {
  await env.put([{ id: 'v1', type: 'memory', content: '1' }]);
  await env.put([{ id: 'v2', type: 'memory', content: '2', supersedes: 'v1' }]);
  await expect(env.put([{ id: 'v3', type: 'memory', content: '3', supersedes: 'v1' }])).rejects.toThrow('already superseded by plugin_relic_v2; supersede that one');
  expect(env.doc('plugin_relic_v3')).toBeUndefined();
  expect(env.doc('plugin_relic_v1')!.superseded_by).toBe('plugin_relic_v2');
});
