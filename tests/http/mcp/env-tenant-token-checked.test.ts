// #3316 repair: an HTTP MCP call with the server token, no tenant header and no tenant argument falls back to
// ORACLE_TENANT_ID. Where that tenant is token-protected the call must show its token, like any request in it: the
// fallback is never a way into a protected tenant. Stand-in upstream (HTTP-proxy mode) records the tenant it was sent.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mcpApp, openSession, TOKEN } from '@tests/mcp/support/mcp-http.ts';

let upstream: ReturnType<typeof Bun.serve>;
let seen: Array<string | null>;
const KEYS = ['ORACLE_HTTP_URL', 'ORACLE_MCP_AUTOSTART_HTTP', 'ORACLE_TENANT_TOKENS', 'ORACLE_TENANT_ID'] as const;
const saved = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));
beforeEach(() => {
  seen = [];
  upstream = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (req) => { seen.push(req.headers.get('x-oracle-tenant')); return Response.json({ results: [], total: 0 }); } });
  process.env.ORACLE_HTTP_URL = `http://127.0.0.1:${upstream.port}`;
  process.env.ORACLE_MCP_AUTOSTART_HTTP = '0';
});
afterEach(() => {
  upstream.stop(true);
  for (const key of KEYS) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; }
});

async function search(headers: Record<string, string> = {}) {
  const app = mcpApp();
  const session = await openSession(app, TOKEN);
  seen.length = 0;
  const body = { jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'oracle_search', arguments: { query: 'x' } } };
  const res = await app.handle(new Request('http://local/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${TOKEN}`, 'mcp-session-id': session, 'mcp-protocol-version': '2025-11-25', ...headers }, body: JSON.stringify(body) }));
  const json = await res.json() as { result: { isError?: boolean; content: Array<{ text: string }> } };
  return { tenant: seen[0], isError: json.result.isError === true, text: json.result.content[0].text };
}

test('ORACLE_TENANT_ID names a protected tenant: a call without its token is refused before any read', async () => {
  process.env.ORACLE_TENANT_ID = 'acme';
  process.env.ORACLE_TENANT_TOKENS = 'acme=atok';
  const refused = await search();
  expect(refused.isError).toBe(true);
  expect(refused.text).toContain('tenant token required');
  expect(refused.tenant).toBeUndefined();
  expect((await search({ 'x-oracle-tenant-token': 'atok' })).tenant).toBe('acme');
});

test('ORACLE_TENANT_ID names an unprotected tenant: the call runs there with no token', async () => {
  process.env.ORACLE_TENANT_ID = 'acme';
  process.env.ORACLE_TENANT_TOKENS = 'other=otok';
  expect((await search()).tenant).toBe('acme');
});
