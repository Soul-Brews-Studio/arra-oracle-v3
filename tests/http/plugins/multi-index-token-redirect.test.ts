/** A redirect to another host is not followed with the token (and the token is never sent there); a redirect inside the same origin is. */
import { afterAll, expect, test } from 'bun:test';
import { indexOf, multiIndexEnv, plug } from './multi-index-fixture.ts';

const env = multiIndexEnv();
const other = env.serve(indexOf(plug('stolen')));
const TOKEN = 'tok-redirect-2c6f90ab';
process.env.ARRA_PLUGIN_INDEX_TOKEN_REDIRECT = TOKEN;
const away = env.serve(null, () => new Response(null, { status: 302, headers: { location: other.url } }));
const inside = env.serve(null, (req) => {
  const url = new URL(req.url);
  if (url.pathname === '/moved.json') return Response.json(indexOf(plug('moved-tool')), { headers: { 'x-seen': req.headers.get('authorization') ?? '' } });
  return new Response(null, { status: 302, headers: { location: '/moved.json' } });
});
afterAll(() => { delete process.env.ARRA_PLUGIN_INDEX_TOKEN_REDIRECT; env.restore(); });

test('to another origin: refused, nothing arrives there, the token is not in the warning', async () => {
  env.writeIndexes({ indexes: [{ name: 'priv', url: away.url, tokenEnv: 'ARRA_PLUGIN_INDEX_TOKEN_REDIRECT' }], includeDefault: false });
  const { json } = await env.get();
  expect(json.plugins).toEqual([]);
  expect(other.hits.count).toBe(0);
  expect(json.warnings[0]).toContain('another host');
  expect(JSON.stringify(json)).not.toContain(TOKEN);
});

test('within the same origin: followed, and the token travels with it', async () => {
  env.fresh();
  env.writeIndexes({ indexes: [{ name: 'priv', url: inside.url, tokenEnv: 'ARRA_PLUGIN_INDEX_TOKEN_REDIRECT' }], includeDefault: false });
  const { json } = await env.get();
  expect(json.plugins.map((p: { name: string }) => p.name)).toEqual(['moved-tool']);
  expect(inside.hits.auth).toEqual([`Bearer ${TOKEN}`, `Bearer ${TOKEN}`]);
});

test('a source with no token still follows a redirect to another host, as before', async () => {
  env.fresh();
  env.writeIndexes({ indexes: [{ name: 'pub', url: away.url }], includeDefault: false });
  const { json } = await env.get();
  expect(json.plugins.map((p: { name: string }) => p.name)).toEqual(['stolen']);
  expect(other.hits.auth).toEqual([null]);
});
