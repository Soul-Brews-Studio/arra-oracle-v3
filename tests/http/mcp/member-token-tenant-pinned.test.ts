// A member token is pinned to its company space: a client-sent X-Oracle-Tenant header or a tenant argument cannot widen it.
// The tool call goes through a stand-in for the server (HTTP-proxy mode) that records the tenant header it was sent.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mcpApp, openSession, callTool, TOKEN } from '@tests/mcp/support/mcp-http.ts';
import { mintFor, resetConnectTables } from '@tests/connect/kit';

let upstream: ReturnType<typeof Bun.serve>;
let seen: Array<string | null>;
const saved = { url: process.env.ORACLE_HTTP_URL, auto: process.env.ORACLE_MCP_AUTOSTART_HTTP };
beforeEach(() => {
  resetConnectTables();
  seen = [];
  upstream = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (req) => { seen.push(req.headers.get('x-oracle-tenant')); return Response.json({ results: [], total: 0 }); } });
  process.env.ORACLE_HTTP_URL = `http://127.0.0.1:${upstream.port}`;
  process.env.ORACLE_MCP_AUTOSTART_HTTP = '0';
});
afterEach(() => {
  upstream.stop(true);
  for (const [key, value] of [['ORACLE_HTTP_URL', saved.url], ['ORACLE_MCP_AUTOSTART_HTTP', saved.auto]] as const) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
});

async function searchAs(token: string, args: Record<string, unknown>, header?: string) {
  const app = mcpApp();
  const session = await openSession(app, token);
  seen.length = 0;
  const body = { jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'oracle_search', arguments: { query: 'x', ...args } } };
  await app.handle(new Request('http://local/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}`, 'mcp-session-id': session, 'mcp-protocol-version': '2025-11-25', ...(header ? { 'x-oracle-tenant': header } : {}) }, body: JSON.stringify(body) }));
  return seen[0];
}

test('the member in space "acme" searches in "acme", whatever header or argument asks for another', async () => {
  const token = await mintFor('ann@acme.test', { 'x-oracle-tenant': 'acme' });
  expect(await searchAs(token, {})).toBe('acme');
  expect(await searchAs(token, {}, 'other-space')).toBe('acme');
  expect(await searchAs(token, { tenantId: 'other-space', tenant: 'other-space' })).toBe('acme');
});

test('the same asks from the server token do choose the space (it is not pinned)', async () => {
  expect(await searchAs(TOKEN, { tenantId: 'other-space' })).toBe('other-space');
  expect(await searchAs(TOKEN, {}, 'other-space')).toBe('other-space');
});

test('a member of the default space is pinned to "default" too', async () => {
  const token = await mintFor('bob@acme.test');
  expect(await searchAs(token, { tenantId: 'other-space' }, 'other-space')).toBe('default');
});
