/** #3388: the ARRA_API_TOKEN layer always needs the Bearer. An ARRA_ADMIN_LOGINS login relayed by tailscale serve does not pass it. */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { PEER_IP_HEADER } from '@/arra/net.ts';
import { isApiAuthorized } from '@/server/api-token-auth.ts';

const keys = ['ARRA_API_TOKEN', 'ARRA_ADMIN_LOGINS'] as const;
const saved: Record<string, string | undefined> = {};
beforeEach(() => {
  for (const k of keys) saved[k] = process.env[k];
  process.env.ARRA_API_TOKEN = 'api-token-for-test';
  process.env.ARRA_ADMIN_LOGINS = 'boss@acme.test';
});
afterEach(() => { for (const k of keys) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } });

const req = (headers: Record<string, string>, method = 'GET') =>
  new Request('http://local/api/search', { method, headers: { [PEER_IP_HEADER]: '127.0.0.1', ...headers } });
const boss = { 'tailscale-user-login': 'boss@acme.test' };
const bearer = { authorization: 'Bearer api-token-for-test' };

describe('the api-token layer and admin logins', () => {
  test('the Bearer passes, no credential is refused', () => {
    expect(isApiAuthorized(req(bearer))).toBe(true);
    expect(isApiAuthorized(req({}))).toBe(false);
  });
  test('an admin login through the relay is refused without the Bearer, read and same-site write', () => {
    expect(isApiAuthorized(req(boss))).toBe(false);
    expect(isApiAuthorized(req({ ...boss, 'tailscale-user-login': 'BOSS@Acme.Test' }))).toBe(false);
    expect(isApiAuthorized(req({ ...boss, 'sec-fetch-site': 'same-origin' }, 'POST'))).toBe(false);
  });
  test('an admin login with the right Bearer passes, with a wrong one it is refused', () => {
    expect(isApiAuthorized(req({ ...boss, ...bearer }))).toBe(true);
    expect(isApiAuthorized(req({ ...boss, ...bearer, 'sec-fetch-site': 'same-origin' }, 'POST'))).toBe(true);
    expect(isApiAuthorized(req({ ...boss, authorization: 'Bearer nope' }))).toBe(false);
    expect(isApiAuthorized(req({ authorization: 'Bearer nope' }))).toBe(false);
  });
  test('a non-admin login is refused', () => {
    expect(isApiAuthorized(req({ 'tailscale-user-login': 'guest@acme.test' }))).toBe(false);
  });
  test('an admin header from a peer that is not the relay (not loopback) is refused', () => {
    expect(isApiAuthorized(req({ ...boss, [PEER_IP_HEADER]: '192.168.1.40' }))).toBe(false);
    expect(isApiAuthorized(req({ ...boss, 'cf-connecting-ip': '203.0.113.9' }))).toBe(false);
  });
  test('a cross-site write by an admin login is refused', () => {
    expect(isApiAuthorized(req({ ...boss, 'sec-fetch-site': 'cross-site' }, 'POST'))).toBe(false);
    expect(isApiAuthorized(req({ ...boss, origin: 'https://evil.example', host: 'oracle.ts.net' }, 'DELETE'))).toBe(false);
  });
  test('no ARRA_ADMIN_LOGINS changes nothing: the login is refused, the Bearer passes', () => {
    delete process.env.ARRA_ADMIN_LOGINS;
    expect(isApiAuthorized(req(boss))).toBe(false);
    expect(isApiAuthorized(req(bearer))).toBe(true);
  });
});
