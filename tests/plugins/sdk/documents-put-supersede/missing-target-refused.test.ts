import { afterAll, beforeAll, expect, test } from 'bun:test';
import { LONG, openSupEnv, type SupEnv } from './_env.ts';

let env: SupEnv;
beforeAll(async () => { env = await openSupEnv(); });
afterAll(() => env.close());
void LONG;

test('a supersedes id the plugin never stored throws before anything is written', async () => {
  await expect(env.put([{ id: 'v2', type: 'memory', content: 'x', supersedes: 'ghost' }])).rejects.toThrow('supersedes ghost: no document of plugin relic');
  expect(env.doc('plugin_relic_v2')).toBeUndefined();
});
