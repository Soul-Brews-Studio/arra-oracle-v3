import { afterAll, beforeAll, expect, test } from 'bun:test';
import { LONG, openSupEnv, type SupEnv } from './_env.ts';

let env: SupEnv;
beforeAll(async () => { env = await openSupEnv(); });
afterAll(() => env.close());
void LONG;

test('a put of a document that is already superseded is refused and not rewritten', async () => {
  await env.put([{ id: 'v1', type: 'memory', content: 'original' }]);
  await env.put([{ id: 'v2', type: 'memory', content: 'newer', supersedes: 'v1' }]);
  const out = await env.put([{ id: 'v1', type: 'memory', content: 'REWRITTEN history' }]);
  expect(out.refused).toEqual(['plugin_relic_v1']);
  expect(out.ids).toEqual([]);
  expect(env.count("SELECT COUNT(*) AS n FROM oracle_fts WHERE content LIKE '%REWRITTEN%'")).toBe(0);
  expect(env.doc('plugin_relic_v1')!.superseded_by).toBe('plugin_relic_v2');
});
