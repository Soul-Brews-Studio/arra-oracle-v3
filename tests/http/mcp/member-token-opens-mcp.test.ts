// A person's token opens /mcp as `member:<login>`; revoked and unknown tokens are 401; the API-key gate lets it reach /mcp and nothing else.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { apiKeyAuthFailure } from '@/middleware/auth.ts';
import { mcpApp, openSession, listNames, initStatus, proxyEnv, TOKEN } from '@tests/mcp/support/mcp-http.ts';
import { call, connect, mintFor, asMaster, resetConnectTables } from '@tests/connect/kit';

let restore: () => void;
beforeEach(() => { restore = proxyEnv(); resetConnectTables(); });
afterEach(() => { restore(); delete process.env.ARRA_API_KEY; });

test('a minted token opens a session and lists tools; revoking it closes the door at once', async () => {
  const token = await mintFor('ann@acme.test');
  const app = mcpApp();
  const session = await openSession(app, token);
  expect((await listNames(app, session, token)).length).toBeGreaterThan(5);
  const id = (await call(connect(), 'GET', '/api/connect/members', { headers: asMaster() })).body.members[0].id;
  await call(connect(), 'POST', `/api/connect/members/${id}/revoke`, { headers: asMaster(), body: {} });
  expect(await initStatus(app, token)).toBe(401);
});

test('an unknown arra_m_ token is 401', async () => {
  expect(await initStatus(mcpApp(), 'arra_m_unknown')).toBe(401);
});

test('a member token works even where no server token is configured', async () => {
  const token = await mintFor('ann@acme.test');
  const app = mcpApp({ env: { ORACLE_MCP_HTTP_TOKEN: '' } });
  expect(await initStatus(app, token)).toBe(200);
  expect(await initStatus(app, TOKEN)).toBe(401);
});

test('with ARRA_API_KEY set, a member token passes the key gate on /mcp only', async () => {
  const token = await mintFor('ann@acme.test');
  process.env.ARRA_API_KEY = 'the-key';
  const bearer = { headers: { authorization: `Bearer ${token}` } };
  expect(apiKeyAuthFailure(new Request('http://local/mcp', bearer))).toBeNull();
  expect(apiKeyAuthFailure(new Request('http://local/api/search', bearer))).toBe('invalid');
});
