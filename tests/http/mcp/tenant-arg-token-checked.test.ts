// #3316: an MCP tool argument (tenant / tenantId / org_id) that names a tenant passes the same ORACLE_TENANT_TOKENS check as
// the X-Oracle-Tenant header, so the server token (or an open server) can never reach a token-protected tenant by argument
// that the header could not. The call goes through a stand-in server (HTTP-proxy mode) that records the tenant it was sent.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mcpApp, openSession, TOKEN } from '@tests/mcp/support/mcp-http.ts';

let upstream: ReturnType<typeof Bun.serve>;
let seen: Array<string | null>;
const saved = { url: process.env.ORACLE_HTTP_URL, auto: process.env.ORACLE_MCP_AUTOSTART_HTTP, tokens: process.env.ORACLE_TENANT_TOKENS };
beforeEach(() => {
  seen = [];
  upstream = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (req) => { seen.push(req.headers.get('x-oracle-tenant')); return Response.json({ results: [], total: 0 }); } });
  process.env.ORACLE_HTTP_URL = `http://127.0.0.1:${upstream.port}`;
  process.env.ORACLE_MCP_AUTOSTART_HTTP = '0';
});
afterEach(() => {
  upstream.stop(true);
  for (const [key, value] of [['ORACLE_HTTP_URL', saved.url], ['ORACLE_MCP_AUTOSTART_HTTP', saved.auto], ['ORACLE_TENANT_TOKENS', saved.tokens]] as const) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

async function search(args: Record<string, unknown>, headers: Record<string, string> = {}) {
  const app = mcpApp();
  const session = await openSession(app, TOKEN);
  seen.length = 0;
  const body = { jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'oracle_search', arguments: { query: 'x', ...args } } };
  const res = await app.handle(new Request('http://local/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${TOKEN}`, 'mcp-session-id': session, 'mcp-protocol-version': '2025-11-25', ...headers }, body: JSON.stringify(body) }));
  const json = await res.json() as { result: { isError?: boolean; content: Array<{ text: string }> } };
  return { tenant: seen[0], isError: json.result.isError === true, text: json.result.content[0].text };
}

test('the server token naming a protected tenant by argument, with no tenant token, is refused before any read', async () => {
  process.env.ORACLE_TENANT_TOKENS = 'acme=acme-token';
  for (const args of [{ tenantId: 'acme' }, { tenant: 'acme' }, { org_id: 'acme' }]) {
    const r = await search(args);
    expect(r.isError).toBe(true);
    expect(r.text).toContain('tenant token required');
    expect(r.tenant).toBeUndefined();
  }
  const wrong = await search({ tenantId: 'acme' }, { 'x-oracle-tenant-token': 'nope' });
  expect(wrong.text).toContain('invalid tenant token');
});

test('with the right tenant token the argument picks that tenant; an unprotected tenant needs none', async () => {
  process.env.ORACLE_TENANT_TOKENS = 'acme=acme-token';
  expect((await search({ tenantId: 'acme' }, { 'x-oracle-tenant-token': 'acme-token' })).tenant).toBe('acme');
  expect((await search({ tenantId: 'other-space' })).tenant).toBe('other-space');
});

test('an open server (no tenant tokens): the argument still chooses the tenant', async () => {
  delete process.env.ORACLE_TENANT_TOKENS;
  expect((await search({ tenantId: 'acme' })).tenant).toBe('acme');
});
