// #3316 repair: with a token for the default tenant, a browser's CORS preflight still passes. A preflight carries no
// header values (no X-Oracle-Tenant, no X-Oracle-Tenant-Token), so refusing it would stop the hosted Studio (another
// origin talking to this server) from making any /api or /mcp call, even with the token stored. The real request after
// it is still checked. Asked through the whole server chain (useMiddlewareChain + wrapFetchChain), as src/server.ts runs it.
import { afterEach, expect, test } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = mkdtempSync(path.join(tmpdir(), 'arra-preflight-'));
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = path.join(root, 'oracle.db');
const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { default: searchRoutes } = await import('@/routes/search/routes.gen.ts');
const { useMiddlewareChain, wrapFetchChain } = await import('@/middleware/chain.ts');
const { Elysia } = await import('elysia');
const app = useMiddlewareChain(new Elysia()).use(searchRoutes);
const chain = wrapFetchChain((request) => app.fetch(request));

const STUDIO = 'https://studio.buildwithoracle.com';
const saved = { tokens: process.env.ORACLE_TENANT_TOKENS, key: process.env.ARRA_API_KEY, off: process.env.ORACLE_DISABLE_MIDDLEWARE };
afterEach(() => {
  for (const [key, value] of [['ORACLE_TENANT_TOKENS', saved.tokens], ['ARRA_API_KEY', saved.key], ['ORACLE_DISABLE_MIDDLEWARE', saved.off]] as const) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

const preflight = (route: string) => chain(new Request(`http://local${route}`, {
  method: 'OPTIONS',
  headers: { origin: STUDIO, 'access-control-request-method': route === '/mcp' ? 'POST' : 'GET', 'access-control-request-headers': 'x-oracle-tenant-token, content-type' },
}));

test('a preflight passes with no tokens, another tenant\'s token, the default token and the "*" entry', async () => {
  delete process.env.ARRA_API_KEY;
  for (const tokens of [undefined, 'acme=atok', 'default=dtok', '*=stok']) {
    if (tokens === undefined) delete process.env.ORACLE_TENANT_TOKENS; else process.env.ORACLE_TENANT_TOKENS = tokens;
    for (const route of ['/api/v1/search?q=x', '/mcp']) {
      const res = await preflight(route);
      expect(res.status).toBe(204);
      expect(res.headers.get('access-control-allow-origin')).toBe(STUDIO);
    }
  }
});

test('the real request after the preflight still needs the default token', async () => {
  delete process.env.ARRA_API_KEY;
  process.env.ORACLE_TENANT_TOKENS = 'default=dtok';
  const without = await chain(new Request('http://local/api/v1/search?q=x', { headers: { origin: STUDIO } }));
  expect(without.status).toBe(400);
  expect(await without.text()).toContain('tenant token required');
  const withToken = await chain(new Request('http://local/api/v1/search?q=x', { headers: { origin: STUDIO, 'x-oracle-tenant-token': 'dtok' } }));
  expect(withToken.status).toBe(200);
});

test('an OPTIONS that is not a preflight, or one with the cors middleware off, is still checked', async () => {
  process.env.ORACLE_TENANT_TOKENS = 'default=dtok';
  const res = await chain(new Request('http://local/api/v1/search?q=x', { method: 'OPTIONS' }));
  expect(res.status).toBe(400);
  // The tenant check runs per request; switching cors off here only changes what the fetch layer lets through.
  process.env.ORACLE_DISABLE_MIDDLEWARE = 'cors';
  expect((await preflight('/api/v1/search?q=x')).status).toBe(400);
});
