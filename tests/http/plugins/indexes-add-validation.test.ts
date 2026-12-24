/** POST /api/plugins/indexes refuses what it cannot keep: a bad name or url, a duplicate, a secret in any form. */
import { afterAll, expect, test } from 'bun:test';
import { setDefaultIndexUrl } from '@/catalog/index-sources.ts';
import { indexOf, multiIndexEnv } from './multi-index-fixture.ts';

const env = multiIndexEnv();
setDefaultIndexUrl(env.serve(indexOf()).url); // the list reads every index
const post = (body: unknown) => env.call('POST', '/api/plugins/indexes', body);
afterAll(() => env.restore());

test('400 for a name that is not a plugin-style name, the reserved default, or a url that is not http(s)', async () => {
  for (const body of [
    { url: 'https://a.example/i.json' },
    { name: 'Has Space', url: 'https://a.example/i.json' },
    { name: 'default', url: 'https://a.example/i.json' },
    { name: 'ok', url: 'ftp://a.example/i.json' },
    { name: 'ok', url: 'not a url' },
    { name: 'ok' },
  ]) expect((await post(body)).status).toBe(400);
  expect((await env.call('POST', '/api/plugins/indexes')).status).toBe(400);
});

test('400 for a body with a field named token: the secret is refused, never echoed, never written', async () => {
  const secret = 'ghp_SECRETVALUE0123456789';
  const res = await post({ name: 'fleet', url: 'https://a.example/i.json', token: secret });
  expect(res.status).toBe(400);
  expect(res.json.error).toContain('"token"');
  expect(res.json.error).toContain('tokenEnv');
  expect(JSON.stringify(res.json)).not.toContain(secret);
  expect((await post({ name: 'fleet', url: 'https://a.example/i.json', apiKey: secret })).status).toBe(400);
  expect((await env.get('/api/plugins/indexes')).json.indexes.map((i: { name: string }) => i.name)).not.toContain('fleet');
});

test('400 for a secret hidden in tokenEnv or in the url', async () => {
  const secret = 'ghp_SECRETVALUE0123456789';
  for (const body of [
    { name: 'a', url: 'https://a.example/i.json', tokenEnv: secret },
    { name: 'a', url: `https://user:${secret}@a.example/i.json` },
    { name: 'a', url: `https://a.example/i.json?token=${secret}` },
  ]) {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.json)).not.toContain(secret);
  }
});

test('409 for a name or url that is already registered', async () => {
  expect((await post({ name: 'one', url: 'https://a.example/i.json' })).status).toBe(200);
  expect((await post({ name: 'one', url: 'https://b.example/i.json' })).status).toBe(409);
  expect((await post({ name: 'two', url: 'https://a.example/i.json' })).status).toBe(409);
});
