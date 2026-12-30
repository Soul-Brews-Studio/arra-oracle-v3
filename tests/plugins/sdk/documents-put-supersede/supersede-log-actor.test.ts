import { afterAll, beforeAll, expect, test } from 'bun:test';
import { LONG, openSupEnv, type SupEnv } from './_env.ts';

let env: SupEnv;
beforeAll(async () => { env = await openSupEnv(); });
afterAll(() => env.close());
void LONG;

test('each marked row gets a supersede_log row: actor plugin:<name>, old and new path, titles NULL', async () => {
  await env.put([{ id: 'v1', type: 'memory', content: '1', project: 'proj' }]);
  await env.put([{ id: 'v2', type: 'memory', content: '2', supersedes: 'v1', supersedeReason: 'why' }]);
  expect(env.all('SELECT old_path, old_id, old_type, new_path, new_id, reason, superseded_by, project, old_title, new_title FROM supersede_log')).toEqual([
    { old_path: 'plugin/relic/v1', old_id: 'plugin_relic_v1', old_type: 'memory', new_path: 'plugin/relic/v2', new_id: 'plugin_relic_v2', reason: 'why', superseded_by: 'plugin:relic', project: 'proj', old_title: null, new_title: null },
  ]);
});
