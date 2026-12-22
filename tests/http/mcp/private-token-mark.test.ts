// The private-space mark (#3436) in a real /mcp tool call: the caller that showed the space's token has it, a member or a
// paired oracle never does. The fetch layer sits in front, as on the server; the tool's handler reports what it sees.
import { afterAll, afterEach, beforeEach, expect, test } from 'bun:test';
import { FETCH_WRAPS } from '@/middleware/chain.ts';
import { privateTokenAccepted } from '@/middleware/private-token-mark.ts';
import { currentTenantId } from '@/middleware/tenant.ts';
import { mcpCallTenant, runInCallSpace } from '@/mcp/tenant.ts';
import { registerPeerToken, resetPeerTokens } from '@/mcp/peer-tokens.ts';
import { mcpToolByName } from '@/tools/mcp-manifest.ts';
import { mintFor, resetConnectTables } from '@tests/connect/kit';
import { mcpApp, openSession, TOKEN } from '@tests/mcp/support/mcp-http.ts';
import { setEnv } from '@tests/_support/env-undo.ts';

const PEER = 'n'.repeat(40), KEY = 'relic-made-up-token', TOOL = 'oracle_tiers';
const tool = mcpToolByName.get(TOOL)!, handler = tool.handler;
let undo = () => {}, seen: Array<[string | undefined, boolean]> = [];
const report = () => { seen.push([currentTenantId(), privateTokenAccepted('relic')]); return { content: [{ type: 'text' as const, text: 'ok' }] }; };
beforeEach(() => {
  seen = [];
  resetPeerTokens();
  resetConnectTables();
  tool.handler = (async () => report()) as never;
  undo = setEnv({ ORACLE_HTTP_URL: undefined, ORACLE_API: undefined, NEO_ARRA_API: undefined, ORACLE_PRIVATE_SPACES: 'relic', ORACLE_TENANT_TOKENS: `relic=${KEY}`, ORACLE_TENANT_TOKEN: undefined, ORACLE_TENANT_ID: undefined });
});
afterEach(() => { undo(); resetPeerTokens(); });
afterAll(() => { tool.handler = handler; });

async function call(bearer: string, headers: Record<string, string> = {}, args: Record<string, unknown> = {}) {
  const app = mcpApp(), session = await openSession(app, bearer);
  const res = await FETCH_WRAPS['tenant-fetch']((request) => app.handle(request))(new Request('http://local/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${bearer}`, 'mcp-session-id': session, 'mcp-protocol-version': '2025-11-25', ...headers },
    body: JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: TOOL, arguments: args } }),
  }));
  return { status: res.status, body: await res.text() };
}
const SPACE = { 'x-oracle-tenant': 'relic' }, SHOWN = { 'x-oracle-tenant-token': KEY };

test('the server token with the space\'s own token: marked, by header or by argument', async () => {
  await call(TOKEN, { ...SPACE, ...SHOWN });
  await call(TOKEN, SHOWN, { tenant: 'relic' });
  expect(seen).toEqual([['relic', true], ['relic', true]]);
});

test('no token or a wrong one: the tool never runs', async () => {
  expect((await call(TOKEN, SPACE)).status).toBe(400);
  expect((await call(TOKEN, { ...SPACE, 'x-oracle-tenant-token': 'nope' })).status).toBe(400);
  expect((await call(TOKEN, {}, { tenant: 'relic' })).body).toContain('tenant token required');
  expect((await call(TOKEN, { 'x-oracle-tenant-token': 'nope' }, { tenant: 'relic' })).body).toContain('invalid tenant token');
  expect(seen).toEqual([]);
});

test('a member never has it, whatever headers it adds', async () => {
  const member = await mintFor('ann@acme.test', { 'x-oracle-tenant': 'acme' });
  await call(member, { ...SPACE, ...SHOWN }, { tenant: 'relic' });
  expect(seen).toEqual([['acme', false]]);
});

test('a paired oracle is refused where ORACLE_TENANT_ID names the private space, and the answer does not name it', async () => {
  registerPeerToken('neo', PEER, null);
  process.env.ORACLE_TENANT_ID = 'relic';
  process.env.ORACLE_TENANT_TOKEN = KEY;
  for (const headers of [{}, { ...SPACE, ...SHOWN }]) {
    const { body } = await call(PEER, headers);
    expect(body).toContain('a paired oracle cannot enter');
    expect(body).not.toContain('relic');
  }
  expect(seen).toEqual([]);
});

test('stdio: only a process that was handed the token has it', () => {
  const run = (extra: unknown = undefined) => runInCallSpace(extra as never, mcpCallTenant(extra as never, { tenant: 'relic' }), () => privateTokenAccepted('relic'));
  expect(() => run()).toThrow('needs ORACLE_TENANT_TOKEN');
  process.env.ORACLE_TENANT_TOKEN = 'nope';
  expect(() => run()).toThrow('invalid tenant token');
  process.env.ORACLE_TENANT_TOKEN = KEY;
  expect(run()).toBe(true);
  // A verified bearer without its request headers is not stdio: the process's own token is not that caller's.
  expect(run({ authInfo: { clientId: 'someone' } })).toBe(false);
});

test('a member or a paired oracle gets no mark in the call, even with the space\'s token in its headers', () => {
  const requestInfo = { headers: { ...SPACE, ...SHOWN } };
  const run = (authInfo?: { clientId: string; extra?: Record<string, unknown> }) => runInCallSpace({ authInfo, requestInfo }, 'relic', () => privateTokenAccepted('relic'));
  expect(run()).toBe(true);
  expect(run({ clientId: 'peer:neo' })).toBe(false);
  expect(run({ clientId: 'member:ann', extra: { tenant: 'relic' } })).toBe(false);
});
