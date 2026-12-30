/** A source with tokenEnv gets `Authorization: Bearer <token>` on its own request; a second source never sees it. */
import { afterAll, expect, test } from 'bun:test';
import { indexOf, multiIndexEnv, plug } from './multi-index-fixture.ts';

const env = multiIndexEnv();
const priv = env.serve(indexOf(plug('secret-tool')));
const pub = env.serve(indexOf(plug('public-tool')));
const TOKEN = 'tok-sent-7f3a91c2';
process.env.ARRA_PLUGIN_INDEX_TOKEN_SENT = TOKEN;
env.writeIndexes({ indexes: [{ name: 'priv', url: priv.url, tokenEnv: 'ARRA_PLUGIN_INDEX_TOKEN_SENT' }, { name: 'pub', url: pub.url }], includeDefault: false });
afterAll(() => { delete process.env.ARRA_PLUGIN_INDEX_TOKEN_SENT; env.restore(); });

test('the private source receives the bearer header, the public one receives none', async () => {
  const { json } = await env.get();
  expect(json.plugins.map((p: { name: string }) => p.name)).toEqual(['secret-tool', 'public-tool']);
  expect(priv.hits.auth).toEqual([`Bearer ${TOKEN}`]);
  expect(pub.hits.auth).toEqual([null]);
  expect(json.warnings).toEqual([]);
  expect(json.indexes.map((i: { name: string; private: boolean }) => [i.name, i.private])).toEqual([['priv', true], ['pub', false]]);
});
