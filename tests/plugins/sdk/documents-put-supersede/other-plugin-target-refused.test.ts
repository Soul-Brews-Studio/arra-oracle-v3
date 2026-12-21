import { afterAll, beforeAll, expect, test } from 'bun:test';
import { LONG, openSupEnv, type SupEnv } from './_env.ts';

let env: SupEnv;
beforeAll(async () => { env = await openSupEnv(); });
afterAll(() => env.close());
void LONG;

test('another plugin\'s document is never superseded, by id or by a forged source file', async () => {
  await env.put([{ id: 'theirs', type: 'memory', content: 'not yours' }], 'other');
  await expect(env.put([{ id: 'v2', type: 'memory', content: 'x', supersedes: 'theirs' }])).rejects.toThrow('no document of plugin relic');
  // a row at relic's source file that another actor created (a vault note, a person) is refused by created_by
  env.dbMod.sqlite.run("INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at, created_by) VALUES ('planted', 'learning', 'plugin/relic/planted', '[]', 1, 1, 1, 'plugin:other')");
  await expect(env.put([{ id: 'v3', type: 'memory', content: 'x', supersedes: 'planted' }])).rejects.toThrow('not a document of plugin relic');
  expect(env.doc('plugin_other_theirs')!.superseded_by).toBeNull();
  expect(env.doc('planted')!.superseded_by).toBeNull();
  expect(env.doc('plugin_relic_v2')).toBeUndefined();
  expect(env.doc('plugin_relic_v3')).toBeUndefined();
});
