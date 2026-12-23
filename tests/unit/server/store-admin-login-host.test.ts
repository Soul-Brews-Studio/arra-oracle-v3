/** #3388: the store-admin gate takes an ARRA_ADMIN_LOGINS login only on a Host the relay or this machine carries. */
import { describe, expect, test } from 'bun:test';
import { PEER_IP_HEADER } from '@/arra/net.ts';
import { storeAdminDenied } from '@/server/store-admin.ts';

const env = { ARRA_ADMIN_LOGINS: 'boss@acme.test' };
const req = (headers: Record<string, string>, method = 'POST') =>
  new Request('http://local/api/settings/tools/toggle', {
    method, headers: { [PEER_IP_HEADER]: '127.0.0.1', 'tailscale-user-login': 'boss@acme.test', 'sec-fetch-site': 'same-origin', 'x-requested-with': 'arra-studio', ...headers },
  });

describe('storeAdminDenied, an admin login and the Host header', () => {
  test('an admin login on a foreign Host is not an admin', () => {
    expect(storeAdminDenied(req({ host: 'evil.example:47778' }), env)?.status).toBe(401);
    expect(storeAdminDenied(req({ host: 'evil.example:47778' }, 'GET'), env)?.status).toBe(401);
  });
  test('an admin login on the tailnet name is an admin', () => {
    expect(storeAdminDenied(req({ host: 'box.tail1234.ts.net' }), env)).toBeNull();
    expect(storeAdminDenied(req({ host: 'box.tail1234.ts.net' }, 'GET'), env)).toBeNull();
  });
  test('a non-admin login on the tailnet name is still named in the 403', () => {
    const denial = storeAdminDenied(req({ host: 'box.tail1234.ts.net', 'tailscale-user-login': 'guest@acme.test' }), env);
    expect(denial?.status).toBe(403);
    expect(denial?.error).toContain('guest@acme.test');
  });
  test('a listed ARRA_TRUSTED_HOSTS name is an admin', () => {
    expect(storeAdminDenied(req({ host: 'oracle.acme.test' }), { ...env, ARRA_TRUSTED_HOSTS: 'oracle.acme.test' })).toBeNull();
  });
});
