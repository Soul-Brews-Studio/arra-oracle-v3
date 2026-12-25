// A member token on /mcp never reaches every space (#3299): X-Oracle-Tenant: * or a tenant argument of "*" leaves the
// call in the member's own space. The tool call goes through a stand-in for the server (HTTP-proxy mode) that records
// the tenant header it was sent: it must never be "*".
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mcpApp, openSession } from '@tests/mcp/support/mcp-http.ts';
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
  return seen;
}

test('the member in "acme" asking for every space by header or argument still searches "acme" only', async () => {
  const token = await mintFor('ann@acme.test', { 'x-oracle-tenant': 'acme' });
  expect(await searchAs(token, {}, '*')).toEqual(['acme']);
  expect(await searchAs(token, { tenantId: '*', tenant: '*' })).toEqual(['acme']);
  expect(await searchAs(token, { tenant: '*' }, '*')).toEqual(['acme']);
});
