import { afterAll, beforeAll, expect, test } from 'bun:test';
import { LONG, openSupEnv, type SupEnv } from './_env.ts';

let env: SupEnv;
beforeAll(async () => { env = await openSupEnv(); });
afterAll(() => env.close());
void LONG;

test('a chunked successor is pointed at through its first chunk', async () => {
  await env.put([{ id: 'v1', type: 'memory', content: 'old' }]);
  const out = await env.put([{ id: 'v2', type: 'memory', content: LONG('new'), supersedes: 'v1' }]);
  expect(env.doc('plugin_relic_v2')).toBeUndefined();
  expect(out.superseded).toEqual(['plugin_relic_v1']);
  expect(env.doc('plugin_relic_v1')!.superseded_by).toBe('plugin_relic_v2__chunk_0');
  expect(env.doc('plugin_relic_v2__chunk_0')).toBeDefined();
});
