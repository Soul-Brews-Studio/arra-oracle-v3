// A person with no token yet must reach /api/connect to get one: the API token gate and the API key gate leave that path to its own checks,
// and every other /api path stays behind them.
import { afterEach, expect, test } from 'bun:test';
import { apiKeyAuthFailure } from '@/middleware/auth.ts';
import { isApiPathProtected } from '@/server/api-token-auth.ts';

const saved = process.env.ARRA_API_KEY;
afterEach(() => { if (saved === undefined) delete process.env.ARRA_API_KEY; else process.env.ARRA_API_KEY = saved; });

test('the API token gate does not cover /api/connect, and still covers its neighbours', () => {
  for (const open of ['/api/connect/me', '/api/connect/token', '/api/connect/members/mt_1/revoke']) expect(isApiPathProtected(open)).toBe(false);
  for (const shut of ['/api/connectors', '/api/connect-evil', '/api/search', '/api/tenants']) expect(isApiPathProtected(shut)).toBe(true);
});

test('the API key gate lets /api/connect through without the key, and /api/search not', () => {
  process.env.ARRA_API_KEY = 'a-key';
  expect(apiKeyAuthFailure(new Request('http://local/api/connect/me'))).toBeNull();
  expect(apiKeyAuthFailure(new Request('http://local/api/connectors'))).toBe('missing');
  expect(apiKeyAuthFailure(new Request('http://local/api/search?q=x'))).toBe('missing');
});
