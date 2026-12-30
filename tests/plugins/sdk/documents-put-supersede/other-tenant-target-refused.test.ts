import { afterAll, beforeAll, expect, test } from 'bun:test';
import { LONG, openSupEnv, type SupEnv } from './_env.ts';

let env: SupEnv;
beforeAll(async () => { env = await openSupEnv(); });
afterAll(() => env.close());
void LONG;

test('a document of the same plugin in another space cannot be superseded from this one', async () => {
  await env.inTenant('acme', () => env.put([{ id: 'v1', type: 'memory', content: 'acme note' }]));
  await expect(env.inTenant('beta', () => env.put([{ id: 'v2', type: 'memory', content: 'x', supersedes: 'v1' }]))).rejects.toThrow('no document of plugin relic with that id in this space');
  expect(env.doc('plugin_relic_v1')).toMatchObject({ tenant_id: 'acme', superseded_by: null });
  expect(env.doc('plugin_relic_v2')).toBeUndefined();
});
