// A paired oracle's token on /mcp never reaches every space (#3299): with X-Oracle-Tenant: * or a tenant argument of
// "*" the call is refused, and the server behind /mcp never receives the all-spaces marker.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { registerPeerToken, resetPeerTokens } from '@/mcp/peer-tokens.ts';
import { mcpApp, openSession } from '@tests/mcp/support/mcp-http.ts';

const PEER = 'q'.repeat(40);
let upstream: ReturnType<typeof Bun.serve>;
let seen: Array<string | null>;
const saved = { url: process.env.ORACLE_HTTP_URL, auto: process.env.ORACLE_MCP_AUTOSTART_HTTP };
beforeEach(() => {
  resetPeerTokens();
  seen = [];
  upstream = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (req) => { seen.push(req.headers.get('x-oracle-tenant')); return Response.json({ results: [], total: 0 }); } });
  process.env.ORACLE_HTTP_URL = `http://127.0.0.1:${upstream.port}`;
  process.env.ORACLE_MCP_AUTOSTART_HTTP = '0';
});
afterEach(() => {
  upstream.stop(true);
  resetPeerTokens();
  for (const [key, value] of [['ORACLE_HTTP_URL', saved.url], ['ORACLE_MCP_AUTOSTART_HTTP', saved.auto]] as const) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
});

async function peerSearch(args: Record<string, unknown>, header?: string) {
  const app = mcpApp();
  const session = await openSession(app, PEER);
  seen.length = 0;
  const body = { jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'oracle_search', arguments: { query: 'x', ...args } } };
  const res = await app.handle(new Request('http://local/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${PEER}`, 'mcp-session-id': session, 'mcp-protocol-version': '2025-11-25', ...(header ? { 'x-oracle-tenant': header } : {}) }, body: JSON.stringify(body) }));
  return { reply: JSON.stringify(await res.json()), seen: [...seen] };
}

test('a peer asking for every space by header or argument is refused, and "*" never reaches the server', async () => {
  registerPeerToken('neo', PEER, Date.now() + 60_000);
  for (const [args, header] of [[{}, '*'], [{ tenant: '*' }, undefined], [{ tenantId: '*' }, '*']] as const) {
    const { reply, seen: sent } = await peerSearch(args, header);
    expect(sent).not.toContain('*');
    expect(reply).toContain('invalid tenant id');
  }
});
