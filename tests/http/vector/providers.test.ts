import { expect, mock, test } from 'bun:test';
import { Elysia } from 'elysia';
import { createApiVersionedFetch } from '@/middleware/api-version.ts';
import { vectorProvidersRoutes } from './_clusters.ts';
import { clearProviderDetectionCache } from '@/vector/provider-detection.ts';
import type { EmbeddingProvider } from '@/vector/types.ts';

function fetcher() {
  const tags = mock(async () => new Response(JSON.stringify({
    models: [{ name: 'bge-m3' }, { name: 'nomic-embed-text' }],
  }), { status: 200 }));
  const app = new Elysia().use(vectorProvidersRoutes({
    env: { OPENAI_API_KEY: 'sk-test', GEMINI_API_KEY: 'g-test' },
    fetcher: tags as unknown as typeof fetch,
    createProvider: (provider): EmbeddingProvider => ({
      name: provider,
      dimensions: 3,
      embed: mock(async () => [[1, 2, 3]]),
    }),
  }));
  return createApiVersionedFetch((request) => app.handle(request));
}

test('GET /api/v1/vector/providers returns detected providers and capabilities', async () => {
  const res = await fetcher()(new Request('http://local/api/v1/vector/providers'));
  const body = await res.json() as { providers: Array<Record<string, unknown>> };

  expect(res.status).toBe(200);
  expect(body.providers).toContainEqual(expect.objectContaining({
    type: 'ollama', status: 'available', models: ['bge-m3', 'nomic-embed-text'],
  }));
  // Cloud keys in the environment add no provider row (#3125).
  expect(body.providers.map((item) => item.type)).toEqual(['ollama']);
});

test('GET /api/v1/vector/providers reports a failed Ollama probe', async () => {
  const app = new Elysia().use(vectorProvidersRoutes({
    env: {},
    fetcher: mock(async () => new Response('down', { status: 503 })) as unknown as typeof fetch,
  }));
  const res = await createApiVersionedFetch((request) => app.handle(request))(
    new Request('http://local/api/v1/vector/providers'),
  );
  const body = await res.json() as { providers: Array<Record<string, unknown>> };

  expect(res.status).toBe(200);
  expect(body.providers).toContainEqual(expect.objectContaining({
    type: 'ollama', available: false, status: 'unavailable', error: 'HTTP 503',
  }));
});


test('GET /api/v1/vector/providers can use warmed cache without re-probing', async () => {
  clearProviderDetectionCache();
  let n = 0;
  const tags = mock(async () => Response.json({ models: [{ name: `cached-${++n}` }] })) as unknown as typeof fetch;
  const app = new Elysia().use(vectorProvidersRoutes({ env: {}, fetcher: tags }));
  const fetch = createApiVersionedFetch((request) => app.handle(request));

  const cachedOne = await (await fetch(new Request('http://local/api/v1/vector/providers?cached=true'))).json() as { providers: Array<{ models?: string[] }> };
  const cachedTwo = await (await fetch(new Request('http://local/api/v1/vector/providers?force=false'))).json() as { providers: Array<{ models?: string[] }> };
  const refreshed = await (await fetch(new Request('http://local/api/v1/vector/providers'))).json() as { providers: Array<{ models?: string[] }> };

  expect(cachedOne.providers[0].models).toEqual(['cached-1']);
  expect(cachedTwo.providers[0].models).toEqual(['cached-1']);
  expect(refreshed.providers[0].models).toEqual(['cached-2']);
  expect(tags).toHaveBeenCalledTimes(2);
  clearProviderDetectionCache();
});

test('POST /api/v1/vector/providers/test probes one provider config', async () => {
  const res = await fetcher()(new Request('http://local/api/v1/vector/providers/test', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ provider: 'remote', model: 'bge-m3', text: 'hello' }),
  }));
  const body = await res.json() as Record<string, unknown>;

  expect(res.status).toBe(200);
  expect(body).toMatchObject({ success: true, provider: 'remote', dimensions: 3 });
});

test('POST /api/v1/vector/providers/test forwards fallback chain config', async () => {
  const seen: unknown[] = [];
  const app = new Elysia().use(vectorProvidersRoutes({
    createProvider: (provider, model, options): EmbeddingProvider => {
      seen.push({ provider, model, options });
      return {
        name: provider,
        dimensions: 5,
        embed: mock(async () => [[1, 2, 3, 4, 5]]),
      };
    },
  }));

  const res = await createApiVersionedFetch((request) => app.handle(request))(
    new Request('http://local/api/v1/vector/providers/test', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        provider: 'ollama',
        model: 'bge-m3',
        fallback: 'remote',
        fallbackChain: ['local'],
        text: 'hello',
      }),
    }),
  );
  const body = await res.json() as Record<string, unknown>;

  expect(res.status).toBe(200);
  expect(body).toMatchObject({ success: true, provider: 'ollama', dimensions: 5, model: 'bge-m3' });
  expect(seen[0]).toEqual({
    provider: 'ollama',
    model: 'bge-m3',
    options: {
      url: undefined,
      dimensions: undefined,
      fallback: 'remote',
      fallbackChain: ['local'],
    },
  });
});

test('POST /api/v1/vector/providers/test returns 503 when provider probe fails', async () => {
  const app = new Elysia().use(vectorProvidersRoutes({
    createProvider: (provider): EmbeddingProvider => ({
      name: provider,
      dimensions: 0,
      embed: mock(async () => { throw new Error('provider unreachable'); }),
    }),
  }));

  const res = await createApiVersionedFetch((request) => app.handle(request))(
    new Request('http://local/api/v1/vector/providers/test', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ provider: 'ollama', model: 'bge-m3' }),
    }),
  );
  const body = await res.json() as Record<string, unknown>;

  expect(res.status).toBe(503);
  expect(body).toMatchObject({
    success: false,
    provider: 'ollama',
    error: 'provider unreachable',
  });
});
