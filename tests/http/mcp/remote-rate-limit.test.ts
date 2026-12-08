// #3157: /mcp counts POSTs per verified bearer token and answers 429 past the limit; the window resets; 0 turns it off.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mcpRateLimitRules } from '@/mcp/http-rate-limit.ts';
import { mcpApp, openSession, TOKEN, proxyEnv } from '@tests/mcp/support/mcp-http.ts';

let restore: () => void;
beforeEach(() => { restore = proxyEnv(); });
afterEach(() => restore());

function list(app: ReturnType<typeof mcpApp>, sessionId: string, token = TOKEN) {
  return app.handle(new Request('http://local/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}`, 'mcp-session-id': sessionId, 'mcp-protocol-version': '2025-11-25' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
  }));
}

test('past the limit a token gets 429 with Retry-After, and the next window works again', async () => {
  let clock = 1_000;
  const app = mcpApp({ env: { ARRA_MCP_RATE_LIMIT_PER_MIN: '5' }, rateLimitNow: () => clock });
  const session = await openSession(app); // 2 POSTs: initialize + initialized
  for (let i = 0; i < 3; i += 1) expect((await list(app, session)).status).toBe(200);
  const limited = await list(app, session);
  expect(limited.status).toBe(429);
  expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);
  expect(((await limited.json()) as any).error.message).toContain('5 requests per minute');
  clock += 61_000;
  expect((await list(app, session)).status).toBe(200);
});

test('a wrong token is a 401 and never opens a bucket', async () => {
  const app = mcpApp({ env: { ARRA_MCP_RATE_LIMIT_PER_MIN: '1' } });
  for (let i = 0; i < 4; i += 1) expect((await list(app, 'none', 'wrong')).status).toBe(401);
});

test('ARRA_MCP_RATE_LIMIT_PER_MIN=0 turns it off; unset means 300 a minute', () => {
  expect(mcpRateLimitRules({ ARRA_MCP_RATE_LIMIT_PER_MIN: '0' })).toEqual([]);
  expect(mcpRateLimitRules({ ORACLE_DISABLE_MIDDLEWARE: 'rate-limiter' })).toEqual([]);
  expect(mcpRateLimitRules({})).toEqual([{ path: '/mcp', limit: 300, windowMs: 60_000, methods: ['POST'] }]);
});
