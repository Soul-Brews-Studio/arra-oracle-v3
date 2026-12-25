import { afterAll, beforeAll, expect, test } from 'bun:test';
import { LONG, openSupEnv, type SupEnv } from './_env.ts';

let env: SupEnv;
beforeAll(async () => { env = await openSupEnv(); });
afterAll(() => env.close());
void LONG;

test('every chunk of a chunked old document is marked', async () => {
  await env.put([{ id: 'big', type: 'memory', content: LONG('old') }]);
  const chunks = env.all<{ id: string }>("SELECT id FROM oracle_documents WHERE source_file = 'plugin/relic/big'");
  expect(chunks.length).toBeGreaterThan(2);
  const out = await env.put([{ id: 'small', type: 'memory', content: 'short', supersedes: 'big' }]);
  expect(out.superseded.sort()).toEqual(chunks.map((c) => c.id).sort());
  expect(env.count("SELECT COUNT(*) AS n FROM oracle_documents WHERE source_file = 'plugin/relic/big' AND superseded_by = 'plugin_relic_small'")).toBe(chunks.length);
});
