/** #3388: /api/arra takes an admin login as the owner only on a Host the relay or this machine carries. */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { PEER_IP_HEADER } from '@/arra/net.ts';
import { isOwnerRequest } from '@/routes/arra/guard.ts';

const keys = ['ARRA_ADMIN_LOGINS', 'ARRA_TRUSTED_HOSTS', 'ORACLE_MCP_HTTP_TOKEN'] as const;
const saved: Record<string, string | undefined> = {};
beforeEach(() => {
  for (const k of keys) { saved[k] = process.env[k]; delete process.env[k]; }
  process.env.ARRA_ADMIN_LOGINS = 'boss@acme.test';
});
afterEach(() => { for (const k of keys) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } });

const req = (headers: Record<string, string>, method = 'GET') =>
  new Request('http://local/api/arra/status', { method, headers: { [PEER_IP_HEADER]: '127.0.0.1', 'tailscale-user-login': 'boss@acme.test', ...headers } });

describe('isOwnerRequest, an admin login and the Host header', () => {
  test('an admin login on a foreign Host is not the owner', () => {
    expect(isOwnerRequest(req({ host: 'evil.example:47778', 'sec-fetch-site': 'same-origin' }))).toBe(false);
    expect(isOwnerRequest(req({ host: 'evil.example:47778', 'sec-fetch-site': 'same-origin' }, 'POST'))).toBe(false);
  });
  test('an admin login on the tailnet name is the owner', () => {
    expect(isOwnerRequest(req({ host: 'box.tail1234.ts.net' }))).toBe(true);
    expect(isOwnerRequest(req({ host: 'box.tail1234.ts.net', 'sec-fetch-site': 'same-origin', 'x-requested-with': 'arra-studio' }, 'POST'))).toBe(true);
  });
  test('the master token is the owner on any relayed Host', () => {
    process.env.ORACLE_MCP_HTTP_TOKEN = 'master-for-test';
    expect(isOwnerRequest(req({ host: 'oracle.acme.test', authorization: 'Bearer master-for-test' }))).toBe(true);
  });
});
