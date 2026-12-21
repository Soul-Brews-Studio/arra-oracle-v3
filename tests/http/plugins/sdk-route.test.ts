/** GET /api/plugins/sdk answers the SDK version and its features. */
import { describe, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import sdkRoute from '@/routes/plugins/sdk.ts';
import { SDK_FEATURES, SDK_VERSION } from '@/plugins/sdk/version.ts';   // the route reports the code's version: a literal here went stale at 0.2.8

describe('GET /api/plugins/sdk', () => {
  test('{ version: SDK_VERSION, features: [...] }', async () => {
    const res = await new Elysia().use(sdkRoute).handle(new Request('http://local/api/plugins/sdk'));
    expect(res.status).toBe(200);
    const body = await res.json() as { version: string; features: string[] };
    expect(body.version).toBe(SDK_VERSION);
    expect(body.features).toEqual([...SDK_FEATURES]);
    expect(body.features).toEqual(expect.arrayContaining(['db', 'documents.search', 'events', 'timeoutMs', 'vectorEngines', 'learnIdentity', 'rawBody', 'engineHeaders', 'vectorQueryById', 'indexingQueue']));
  });

  test('lists the 0.3.0 features', async () => {
    const res = await new Elysia().use(sdkRoute).handle(new Request('http://local/api/plugins/sdk'));
    const body = await res.json() as { features: string[] };
    expect(body.features).toEqual(expect.arrayContaining(['tracesPut', 'tracesAdopt', 'putSupersedes', 'putNoVectors', 'putRefusesAllSpaces']));
  });

  test('lists the 0.3.0 features', async () => {
    const res = await new Elysia().use(sdkRoute).handle(new Request('http://local/api/plugins/sdk'));
    const body = await res.json() as { features: string[] };
    expect(body.features).toEqual(expect.arrayContaining(['tracesPut', 'tracesAdopt', 'putSupersedes', 'putNoVectors', 'putRefusesAllSpaces']));
  });

  test('is served by the app, ahead of GET /api/plugins/:name', async () => {
    const { createRoutes } = await import('@/routes/plugins/routes.gen.ts');
    const res = await new Elysia().use(createRoutes()).handle(new Request('http://local/api/plugins/sdk'));
    expect((await res.json() as { version: string }).version).toBe(SDK_VERSION);
  });
});
