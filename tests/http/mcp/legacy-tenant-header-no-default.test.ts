// #3316 repair: /mcp reads the request's tenant the way the fetch layer does. X-Tenant-ID and X-Org-Id name a tenant
// too, so a call carrying one (and that tenant's token) runs in that tenant, never in the token-protected default
// tenant. A call that would land in default shows the default token, whatever brought it there.
// The stand-in server (HTTP-proxy mode) records the tenant each call was sent.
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
  process.env.ORACLE_TENANT_TOKENS = 'default=dtok,acme=atok';
});
afterEach(() => {
  upstream.stop(true);
  for (const [key, value] of [['ORACLE_HTTP_URL', saved.url], ['ORACLE_MCP_AUTOSTART_HTTP', saved.auto], ['ORACLE_TENANT_TOKENS', saved.tokens]] as const) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

async function search(headers: Record<string, string>) {
  const app = mcpApp();
  const session = await openSession(app, TOKEN);
  seen.length = 0;
  const body = { jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'oracle_search', arguments: { query: 'x' } } };
  const res = await app.handle(new Request('http://local/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${TOKEN}`, 'mcp-session-id': session, 'mcp-protocol-version': '2025-11-25', ...headers }, body: JSON.stringify(body) }));
  const json = await res.json() as { result: { isError?: boolean; content: Array<{ text: string }> } };
  return { tenant: seen[0], isError: json.result.isError === true, text: json.result.content[0].text };
}

test('X-Tenant-ID or X-Org-Id with that tenant\'s token runs in that tenant, never in default', async () => {
  for (const name of ['x-tenant-id', 'x-org-id']) {
    const r = await search({ [name]: 'acme', 'x-oracle-tenant-token': 'atok' });
    expect(r.isError).toBe(false);
    expect(r.tenant).toBe('acme');
  }
});

test('a call that would land in the token-protected default tenant without its token is refused before any read', async () => {
  const bare = await search({});
  expect(bare.isError).toBe(true);
  expect(bare.text).toContain('tenant token required');
  expect(bare.tenant).toBeUndefined();
  const wrong = await search({ 'x-oracle-tenant-token': 'atok' });
  expect(wrong.text).toContain('invalid tenant token');
  expect(wrong.tenant).toBeUndefined();
  expect((await search({ 'x-oracle-tenant-token': 'dtok' })).isError).toBe(false);
});
