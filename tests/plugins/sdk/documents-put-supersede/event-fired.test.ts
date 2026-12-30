import { afterAll, beforeAll, expect, test } from 'bun:test';
import { LONG, openSupEnv, type SupEnv } from './_env.ts';

let env: SupEnv;
beforeAll(async () => { env = await openSupEnv(); });
afterAll(() => env.close());
void LONG;

test('core:document-superseded is announced with { oldId, newId, reason }, after the commit', async () => {
  const { onPluginEvent } = await import('@/plugins/sdk/events.ts');
  const seen: unknown[] = [];
  onPluginEvent('core:document-superseded', (payload) => { seen.push(payload); });
  await env.put([{ id: 'v1', type: 'memory', content: '1' }]);
  await env.put([{ id: 'v2', type: 'memory', content: '2', supersedes: 'v1', supersedeReason: 'r' }]);
  await new Promise((r) => setTimeout(r, 20));
  expect(seen).toEqual([{ oldId: 'plugin_relic_v1', newId: 'plugin_relic_v2', reason: 'r' }]);
});
