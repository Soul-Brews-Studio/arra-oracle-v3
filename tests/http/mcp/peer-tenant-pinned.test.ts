// #3316: a paired oracle's token is pinned to this server's own space (pairing names no tenant): a tenant argument or an
// X-Oracle-Tenant header cannot move its call into another tenant. The stand-in server records the tenant it was sent.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { registerPeerToken, resetPeerTokens } from '@/mcp/peer-tokens.ts';
import { mcpApp, openSession } from '@tests/mcp/support/mcp-http.ts';
import { setEnv } from '@tests/_support/env-undo.ts';

const NEO = 'n'.repeat(40);
let upstream: ReturnType<typeof Bun.serve>;
let seen: Array<string | null>;
const saved = { url: process.env.ORACLE_HTTP_URL, auto: process.env.ORACLE_MCP_AUTOSTART_HTTP };
let undo = () => {};
beforeEach(() => {
  resetPeerTokens();
  seen = [];
  upstream = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (req) => { seen.push(req.headers.get('x-oracle-tenant')); return Response.json({ results: [], total: 0 }); } });
  process.env.ORACLE_HTTP_URL = `http://127.0.0.1:${upstream.port}`;
  process.env.ORACLE_MCP_AUTOSTART_HTTP = '0';
});
afterEach(() => {
  upstream.stop(true);
  undo(); undo = () => {};
  resetPeerTokens();
  for (const [key, value] of [['ORACLE_HTTP_URL', saved.url], ['ORACLE_MCP_AUTOSTART_HTTP', saved.auto]] as const) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
});

async function searchAsPeer(args: Record<string, unknown>, header?: string) {
  const app = mcpApp();
  const session = await openSession(app, NEO);
  seen.length = 0;
  const body = { jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'oracle_search', arguments: { query: 'x', ...args } } };
  await app.handle(new Request('http://local/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${NEO}`, 'mcp-session-id': session, 'mcp-protocol-version': '2025-11-25', ...(header ? { 'x-oracle-tenant': header } : {}) }, body: JSON.stringify(body) }));
  return seen[0];
}

test('a peer searches the default space, whatever argument or header names another', async () => {
  registerPeerToken('neo', NEO, null);
  expect(await searchAsPeer({})).toBe('default');
  expect(await searchAsPeer({ tenantId: 'acme', tenant: 'acme', org_id: 'acme' })).toBe('default');
  expect(await searchAsPeer({}, 'acme')).toBe('default');
});

test('a server whose own space is private sends no peer call upstream; the same server with an open space does', async () => {
  registerPeerToken('neo', NEO, null);
  undo = setEnv({ ORACLE_PRIVATE_SPACES: 'relic', ORACLE_TENANT_TOKENS: 'relic=made-up,acme=made-up', ORACLE_TENANT_TOKEN: undefined, ORACLE_TENANT_ID: 'Relic' });
  expect(await searchAsPeer({})).toBeUndefined();
  process.env.ORACLE_TENANT_ID = 'acme';
  expect(await searchAsPeer({})).toBe('acme');
});
