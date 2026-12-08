/** `rawBody: true` on an apiRoutes[] entry (#3140 B3, #3146): the bytes arrive untouched, through the real loader and the real guards. */
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { createUnifiedPluginRouteMount, createUnifiedRuntimeRef } from '@/plugins/runtime-routes.ts';
import { createBodyLimitMiddleware } from '@/middleware/body-limit.ts';
import { normalizeUnifiedPluginManifest } from '@/plugins/unified-manifest.ts';
import { pluginDir } from './_fixtures.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-raw-body-'));
const saved = { limit: process.env.ARRA_MAX_BODY_KB };
let app: Elysia;
let makeApp: () => Elysia;
let withoutLimitHook: () => Elysia;
let called = 0;
(globalThis as { __rawCalled?: () => void }).__rawCalled = () => { called += 1; };
const restore = (key: string, value: string | undefined) => { if (value === undefined) delete process.env[key]; else process.env[key] = value; };

beforeAll(async () => {
  delete process.env.ARRA_API_TOKEN; delete process.env.ARRA_API_KEY;
  pluginDir(tmp, 'rawp', {
    sdk: '^0.2.0',
    apiRoutes: [
      { path: '/api/rawp/raw', methods: ['PUT', 'POST'], handler: 'raw', rawBody: true },
      { path: '/api/rawp/parsed', methods: ['PUT', 'POST'], handler: 'parsed' },
    ],
  }, `
    const hex = (bytes) => Buffer.from(bytes).toString('hex');
    export async function raw(ctx) {
      globalThis.__rawCalled();
      const fromRequest = ctx.request ? new Uint8Array(await ctx.request.arrayBuffer()) : null; // still unread
      return { ok: true, body: { raw: hex(ctx.rawBody), isBytes: ctx.rawBody instanceof Uint8Array, body: ctx.body ?? null, requestStillReadable: fromRequest ? hex(fromRequest) === hex(ctx.rawBody) : false } };
    }
    export async function parsed(ctx) { return { ok: true, body: { raw: ctx.rawBody ? 'present' : 'absent', body: ctx.body ?? null } }; }
  `);
  const runtime = await loadUnifiedPlugins({ dirs: [tmp], warn: () => {} });
  const ref = createUnifiedRuntimeRef(runtime);
  makeApp = () => new Elysia().use(createBodyLimitMiddleware()).use(createUnifiedPluginRouteMount(ref)); // the limit is read when the middleware is made
  withoutLimitHook = () => new Elysia().use(createUnifiedPluginRouteMount(ref));
  app = makeApp();
});
afterEach(() => { called = 0; restore('ARRA_MAX_BODY_KB', saved.limit); delete process.env.ARRA_API_TOKEN; delete process.env.ARRA_API_KEY; app = makeApp(); });
afterAll(() => { rmSync(tmp, { recursive: true, force: true }); });

const send = (path: string, body: BodyInit | null, type: string | null, method = 'PUT', headers: Record<string, string> = {}) =>
  app.handle(new Request(`http://local${path}`, { method, body, headers: { ...(type ? { 'content-type': type } : {}), ...headers } }));
const hex = (text: string | Uint8Array) => Buffer.from(text).toString('hex');

describe('the bytes arrive untouched, whatever the content type', () => {
  test.each([
    ['text/plain', 'snapshot bytes: ψ and \u0000 and CRLF\r\n'],
    ['text/plain; charset=utf-8', ' leading space, no trim '],
    ['application/json', '{"a":1,\n "b":[1,2]}  '],
    ['application/json', '\u0000\u0001 not json at all ÿ'], // a JSON content type with bytes that are not JSON
    ['application/x-ndjson', '{"id":1}\n{"id":2}\n{"id":3}\n'],
    ['application/x-www-form-urlencoded', 'a=1&b=%CE%A8'],
    ['application/octet-stream', 'plain bytes'],
    [null, 'no content type at all'],
  ])('%s', async (type, text) => {
    const res = await send('/api/rawp/raw', text, type);
    expect(res.status).toBe(200);
    const body = await res.json() as { raw: string; isBytes: boolean; body: unknown; requestStillReadable: boolean };
    expect(body.raw).toBe(hex(text));
    expect(body).toMatchObject({ isBytes: true, body: null, requestStillReadable: true });
  });

  test('binary bytes: every byte value 0..255 comes through', async () => {
    const all = Uint8Array.from({ length: 256 }, (_, i) => i);
    const body = await (await send('/api/rawp/raw', all, 'application/zstd')).json() as { raw: string };
    expect(body.raw).toBe(hex(all));
  });

  test('an empty body is an empty Uint8Array, not an error', async () => {
    const res = await send('/api/rawp/raw', null, 'text/plain', 'POST');
    expect(await res.json()).toMatchObject({ raw: '', isBytes: true });
  });

  test('without the flag a route is as it was: the body is parsed, there is no rawBody', async () => {
    const json = await (await send('/api/rawp/parsed', '{"a":1}', 'application/json')).json() as { raw: string; body: unknown };
    expect(json).toEqual({ raw: 'absent', body: { a: 1 } });
    const text = await (await send('/api/rawp/parsed', 'hello', 'text/plain')).json() as { raw: string; body: unknown };
    expect(text).toEqual({ raw: 'absent', body: 'hello' });
  });
});

describe('the guards still come first', () => {
  test('the token guard answers 401 before the handler runs, and a good token gets the bytes', async () => {
    process.env.ARRA_API_TOKEN = 'secret-token';
    const denied = await send('/api/rawp/raw', 'x', 'text/plain');
    expect(denied.status).toBe(401);
    expect(called).toBe(0);
    const ok = await send('/api/rawp/raw', 'x', 'text/plain', 'PUT', { authorization: 'Bearer secret-token' });
    expect(ok.status).toBe(200);
    expect(called).toBe(1);
  });

  test('a body over the limit is 413 by Content-Length, and the handler never runs', async () => {
    process.env.ARRA_MAX_BODY_KB = '1';
    app = makeApp();
    const res = await send('/api/rawp/raw', 'x'.repeat(2048), 'text/plain');
    expect(res.status).toBe(413);
    expect(called).toBe(0);
    expect((await send('/api/rawp/raw', 'x'.repeat(1024), 'application/x-ndjson')).status).toBe(200); // exactly the limit passes
  });

  test('the route enforces the limit itself too: with the body-limit hook absent, a 2 KB body is still 413 and the handler does not run', async () => {
    process.env.ARRA_MAX_BODY_KB = '1';
    app = withoutLimitHook();
    expect((await send('/api/rawp/raw', 'x'.repeat(2048), 'text/plain')).status).toBe(413);
    expect(called).toBe(0);
    expect((await send('/api/rawp/raw', 'x'.repeat(100), 'text/plain')).status).toBe(200);
  });

  test('the limit also holds when nothing declares a length: core\'s own count stops a streamed body', async () => {
    process.env.ARRA_MAX_BODY_KB = '1';
    const { readRawBody } = await import('@/plugins/raw-body.ts');
    const stream = (size: number) => new Request('http://local/x', { method: 'PUT', body: new ReadableStream({ start(c) { c.enqueue(new Uint8Array(size)); c.close(); } }), duplex: 'half' } as RequestInit);
    const over = await readRawBody(stream(2048));
    expect(over).toBeInstanceOf(Response);
    expect((over as Response).status).toBe(413);
    expect(await readRawBody(stream(1024))).toBeInstanceOf(Uint8Array);
  });
});

describe('manifest', () => {
  const base = { name: 'p', version: '1.0.0', entry: './index.ts' };
  test('rawBody is kept on a route that can carry a body', () => {
    const manifest = normalizeUnifiedPluginManifest({ ...base, apiRoutes: [{ path: '/api/p/x', methods: ['PUT'], handler: 'h', rawBody: true }] });
    expect(manifest.apiRoutes[0].rawBody).toBe(true);
    expect(normalizeUnifiedPluginManifest({ ...base, apiRoutes: [{ path: '/api/p/x', methods: ['GET'], handler: 'h' }] }).apiRoutes[0].rawBody).toBeUndefined();
  });

  test.each([
    [{ methods: ['PUT'], rawBody: 'yes' }, 'rawBody must be a boolean'],
    [{ methods: ['GET'], rawBody: true }, 'rawBody needs a POST, PUT, PATCH or DELETE'],
    [{ rawBody: true }, 'rawBody needs a POST, PUT, PATCH or DELETE'],
  ])('refuses %j', (entry, message) => {
    expect(() => normalizeUnifiedPluginManifest({ ...base, apiRoutes: [{ path: '/api/p/x', handler: 'h', ...entry }] })).toThrow(message);
  });
});
