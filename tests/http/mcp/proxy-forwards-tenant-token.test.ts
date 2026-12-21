// #3316 repair: the HTTP-proxy MCP path (stdio, or ORACLE_HTTP_URL) sends the call's tenant token upstream, so a server
// with a token for the default tenant (or a protected tenant) still answers proxied calls. It sends this process's own
// ORACLE_TENANT_TOKENS entry for the call's tenant (default when none), or ORACLE_TENANT_TOKEN when that is set.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { proxyToolCall } from '@/mcp/http-proxy.ts';

let upstream: ReturnType<typeof Bun.serve>;
let seen: Array<{ tenant: string | null; token: string | null }>;
const saved = { tokens: process.env.ORACLE_TENANT_TOKENS, token: process.env.ORACLE_TENANT_TOKEN };
beforeEach(() => {
  seen = [];
  upstream = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (req) => {
    seen.push({ tenant: req.headers.get('x-oracle-tenant'), token: req.headers.get('x-oracle-tenant-token') });
    return Response.json({ results: [], total: 0 });
  } });
  process.env.ORACLE_TENANT_TOKENS = 'default=dtok,acme=atok';
  delete process.env.ORACLE_TENANT_TOKEN;
});
afterEach(() => {
  upstream.stop(true);
  for (const [key, value] of [['ORACLE_TENANT_TOKENS', saved.tokens], ['ORACLE_TENANT_TOKEN', saved.token]] as const) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

const call = async (tenant: string | undefined) => {
  seen.length = 0;
  await proxyToolCall(`http://127.0.0.1:${upstream.port}`, 'oracle_search', { query: 'x' }, tenant);
  return seen[0];
};

test('a proxied call carries its tenant\'s token: default with no tenant, the named tenant otherwise', async () => {
  expect(await call(undefined)).toEqual({ tenant: null, token: 'dtok' });
  expect(await call('default')).toEqual({ tenant: 'default', token: 'dtok' });
  expect(await call('acme')).toEqual({ tenant: 'acme', token: 'atok' });
  expect(await call('open-space')).toEqual({ tenant: 'open-space', token: null });
});

test('ORACLE_TENANT_TOKEN, when set, is the token sent', async () => {
  process.env.ORACLE_TENANT_TOKEN = 'given';
  expect((await call('acme')).token).toBe('given');
});
