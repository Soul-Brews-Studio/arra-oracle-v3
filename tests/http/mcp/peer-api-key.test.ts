// A server with ARRA_API_KEY: a paired oracle's token opens /mcp (and only /mcp); an unknown token still gets 401 (#3167).
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { registerPeerToken, resetPeerTokens } from '@/mcp/peer-tokens.ts';
import { apiKeyAuthFailure } from '@/middleware/auth.ts';

const PEER = 'q'.repeat(40);
const req = (path: string, token?: string) => new Request(`http://local${path}`, token ? { headers: { authorization: `Bearer ${token}` } } : {});
let before: string | undefined;
beforeEach(() => { before = process.env.ARRA_API_KEY; process.env.ARRA_API_KEY = 'k'.repeat(32); resetPeerTokens(); });
afterEach(() => { if (before === undefined) delete process.env.ARRA_API_KEY; else process.env.ARRA_API_KEY = before; resetPeerTokens(); });

test('a live peer token passes the API key gate on /mcp only', () => {
  registerPeerToken('white', PEER, Date.now() + 60_000);
  expect(apiKeyAuthFailure(req('/mcp', PEER))).toBeNull();
  expect(apiKeyAuthFailure(req('/api/search?q=x', PEER))).toBe('invalid');
  expect(apiKeyAuthFailure(req('/api/learn', PEER))).toBe('invalid');
});

test('an unknown or expired token is refused on /mcp; the key itself still works everywhere', () => {
  expect(apiKeyAuthFailure(req('/mcp', PEER))).toBe('invalid');
  registerPeerToken('white', PEER, Date.now() - 1);
  expect(apiKeyAuthFailure(req('/mcp', PEER))).toBe('invalid');
  expect(apiKeyAuthFailure(req('/mcp', 'k'.repeat(32)))).toBeNull();
  expect(apiKeyAuthFailure(req('/mcp'))).toBe('missing');
});
