/**
 * Which pages may read this server's answers when nobody set ARRA_CORS_ORIGINS: the hosted Studio and the local dev ports.
 * An origin is compared whole, as the browser sent it: never by its end, its start, or after tidying it up. Asked through the
 * plain request, the preflight with the private-network header, and the redirect to /api/v1.
 */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { createApiVersionedFetch } from '@/middleware/api-version.ts';
import { createCorsMiddleware, createPrivateNetworkPreflightMiddleware, parseCorsOrigins } from '@/middleware/cors.ts';

const STUDIO = 'https://studio.buildwithoracle.com';
const NAMES = ['ARRA_CORS_ORIGINS', 'ORACLE_CORS_ORIGIN', 'CORS_ORIGIN'];
const saved = NAMES.map((name) => process.env[name]);
beforeAll(() => { for (const name of NAMES) delete process.env[name]; });
afterAll(() => NAMES.forEach((name, i) => { if (saved[i] === undefined) delete process.env[name]; else process.env[name] = saved[i]; }));

/** What the server answers to that origin: [plain request, preflight, preflight's private network, redirect]. */
async function asked(origin: string): Promise<(string | null)[]> {
  const app = new Elysia().use(createPrivateNetworkPreflightMiddleware()).use(createCorsMiddleware()).get('/api/health', () => 'ok').get('/api/list', () => 'ok');
  const url = 'http://localhost/api/health';
  const plain = await app.handle(new Request(url, { headers: { origin } }));
  expect([plain.status, await plain.text()]).toEqual([200, 'ok']);
  const flight = await app.handle(new Request(url, { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'GET', 'access-control-request-private-network': 'true' } }));
  const versioned = await createApiVersionedFetch((request) => app.handle(request))(new Request('http://localhost/api/list', { headers: { origin } }));
  const allow = (r: Response) => r.headers.get('access-control-allow-origin');
  if (!allow(plain)) expect(plain.headers.get('access-control-allow-credentials')).toBeNull();
  return [allow(plain), allow(flight), flight.headers.get('access-control-allow-private-network'), allow(versioned)];
}

test('the default list, whole', () => {
  expect(parseCorsOrigins().origins).toEqual(['http://localhost:3000', 'http://127.0.0.1:3000', 'http://localhost:4321', 'http://127.0.0.1:4321', STUDIO]);
});

test('the hosted Studio is answered, in every way it asks', async () => {
  expect(await asked(STUDIO)).toEqual([STUDIO, STUDIO, 'true', STUDIO]);
});

test.each([
  'https://zz.buildwithoracle.com', // a made-up subdomain: there is no rule for the domain
  'https://god.buildwithoracle.com', 'https://feed.buildwithoracle.com', 'https://v4.buildwithoracle.com', 'https://arra-oracle-studio.laris.workers.dev', // each page is named, or it gets nothing
  'https://buildwithoracle.com', 'https://zz-studio.buildwithoracle.com', 'https://a.studio.buildwithoracle.com',
  'https://studio.buildwithoracle.com.zz.test', 'https://studio.buildwithoracle.com.',
  'http://studio.buildwithoracle.com', 'https://studio.buildwithoracle.com:8443', 'https://studio.buildwithoracle.com:443',
  'https://Studio.BuildWithOracle.com', 'HTTPS://studio.buildwithoracle.com', 'https://studio.buildwithoracle.com/', 'https://studio.buildwithoracle.com@zz.test',
  'http://localhost:3001', 'http://localhost:3000.zz.test', 'null', '*',
])('%s gets no CORS answer', async (origin) => {
  expect(await asked(origin)).toEqual([null, null, null, null]);
});

test('ARRA_CORS_ORIGINS replaces the default list: a page named there is answered, the hosted Studio only when it is named too', async () => {
  const page = 'https://studio.example.test';
  try {
    process.env.ARRA_CORS_ORIGINS = page;
    expect(await asked(page)).toEqual([page, page, 'true', page]);
    expect(await asked(STUDIO)).toEqual([null, null, null, null]);
    process.env.ARRA_CORS_ORIGINS = `${page},${STUDIO}`;
    expect((await asked(page))[0]).toBe(page);
    expect((await asked(STUDIO))[0]).toBe(STUDIO);
  } finally { delete process.env.ARRA_CORS_ORIGINS; }
});

test('a list with no usable entry lets nobody in: it does not fall back to the default list', async () => {
  try {
    for (const bad of ['*', 'null', 'studio.buildwithoracle.com', '"https://studio.buildwithoracle.com"', ',', 'file:///tmp/a.html, *']) {
      process.env.ARRA_CORS_ORIGINS = bad;
      expect([bad, parseCorsOrigins().origins]).toEqual([bad, []]);
      expect([bad, ...await asked(STUDIO)]).toEqual([bad, null, null, null, null]);
    }
  } finally { delete process.env.ARRA_CORS_ORIGINS; }
});
