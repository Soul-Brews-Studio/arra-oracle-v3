/** #3125: probing a provider that left core answers with the install sentence, not a schema 422. */
import { expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { vectorProvidersRoutes } from './_clusters.ts';

const probe = (provider: string) => new Elysia().use(vectorProvidersRoutes({ env: {} })).handle(new Request('http://local/api/vector/providers/test', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ provider }),
}));

test('POST /api/vector/providers/test with openai names the plugin to install', async () => {
  const res = await probe('openai');
  expect(res.status).toBe(503);
  expect(await res.json()).toMatchObject({ success: false, provider: 'openai', error: expect.stringContaining('moved to plugin arra-embed-openai') });
});

test('POST /api/vector/providers/test with cloudflare-ai says nothing replaced it', async () => {
  const res = await probe('cloudflare-ai');
  expect(res.status).toBe(503);
  expect(await res.json()).toMatchObject({ success: false, error: expect.stringContaining('left core and no plugin provides it') });
});

test('POST /api/vector/providers/test with a name nobody knows is still a schema error', async () => {
  expect((await probe('banana')).status).toBe(422);
});
