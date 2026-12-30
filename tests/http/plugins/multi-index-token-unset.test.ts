/** A tokenEnv naming an unset variable fetches without auth and warns, naming the VARIABLE. */
import { afterAll, expect, test } from 'bun:test';
import { indexOf, multiIndexEnv, plug } from './multi-index-fixture.ts';

const env = multiIndexEnv();
const priv = env.serve(indexOf(plug('secret-tool')));
delete process.env.ARRA_PLUGIN_INDEX_TOKEN_UNSET;
env.writeIndexes({ indexes: [{ name: 'priv', url: priv.url, tokenEnv: 'ARRA_PLUGIN_INDEX_TOKEN_UNSET' }], includeDefault: false });
afterAll(() => env.restore());

test('no Authorization header, a warning that names the variable', async () => {
  const { json } = await env.get();
  expect(priv.hits.auth).toEqual([null]);
  expect(json.warnings).toHaveLength(1);
  expect(json.warnings[0]).toContain('ARRA_PLUGIN_INDEX_TOKEN_UNSET is not set');
  expect(json.plugins.map((p: { name: string }) => p.name)).toEqual(['secret-tool']);
});

test('a tokenEnv that is not a variable name is dropped and never echoed', async () => {
  env.fresh();
  env.writeIndexes({ indexes: [{ name: 'priv', url: priv.url, tokenEnv: 'ghp_pasted secret!' }], includeDefault: false });
  const { json } = await env.get();
  expect(JSON.stringify(json)).not.toContain('ghp_pasted');
  expect(json.warnings[0]).toContain('not a variable name');
});
