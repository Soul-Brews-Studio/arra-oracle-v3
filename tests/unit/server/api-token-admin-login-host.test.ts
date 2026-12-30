/** #3388: an admin login does not pass the ARRA_API_TOKEN layer on any Host: loopback, the tailnet name or address, a listed name, a foreign one. */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { PEER_IP_HEADER } from '@/arra/net.ts';
import { isApiAuthorized } from '@/server/api-token-auth.ts';

const keys = ['ARRA_API_TOKEN', 'ARRA_ADMIN_LOGINS', 'ARRA_TRUSTED_HOSTS'] as const;
const saved: Record<string, string | undefined> = {};
beforeEach(() => {
  for (const k of keys) saved[k] = process.env[k];
  process.env.ARRA_API_TOKEN = 'api-token-for-test';
  process.env.ARRA_ADMIN_LOGINS = 'boss@acme.test';
  delete process.env.ARRA_TRUSTED_HOSTS;
});
afterEach(() => { for (const k of keys) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } });

const req = (headers: Record<string, string>, method = 'GET') =>
  new Request('http://local/api/search', { method, headers: { [PEER_IP_HEADER]: '127.0.0.1', 'tailscale-user-login': 'boss@acme.test', ...headers } });

describe('the api-token layer, an admin login and the Host header', () => {
  test('an admin login on a foreign Host is refused, read and same-origin write', () => {
    expect(isApiAuthorized(req({ host: 'evil.example:47778', 'sec-fetch-site': 'same-origin' }))).toBe(false);
    expect(isApiAuthorized(req({ host: 'evil.example:47778', 'sec-fetch-site': 'same-origin' }, 'POST'))).toBe(false);
    expect(isApiAuthorized(req({ host: 'evil.example', 'tailscale-user-login': 'BOSS@Acme.Test' }))).toBe(false);
  });
  test('an admin login on the tailnet name or address is refused too', () => {
    expect(isApiAuthorized(req({ host: 'box.tail1234.ts.net' }))).toBe(false);
    expect(isApiAuthorized(req({ host: 'box.tail1234.ts.net:47778', 'sec-fetch-site': 'same-origin' }, 'POST'))).toBe(false);
    expect(isApiAuthorized(req({ host: '100.101.102.103:8443' }))).toBe(false);
  });
  test('an admin login on a loopback Host is refused too', () => {
    for (const host of ['localhost:47778', '127.0.0.1:47778', '[::1]:47778']) {
      expect([host, isApiAuthorized(req({ host }))]).toEqual([host, false]);
      expect([host, isApiAuthorized(req({ host, 'sec-fetch-site': 'same-origin' }, 'POST'))]).toEqual([host, false]);
    }
  });
  test('the Bearer passes on any Host', () => {
    for (const host of ['evil.example', 'box.tail1234.ts.net:47778', 'localhost:47778']) {
      expect([host, isApiAuthorized(req({ host, authorization: 'Bearer api-token-for-test' }))]).toEqual([host, true]);
    }
  });
  test('ARRA_TRUSTED_HOSTS does not open the layer to a login', () => {
    process.env.ARRA_TRUSTED_HOSTS = 'oracle.acme.test';
    expect(isApiAuthorized(req({ host: 'oracle.acme.test' }))).toBe(false);
    expect(isApiAuthorized(req({ host: 'evil.example' }))).toBe(false);
  });
});
