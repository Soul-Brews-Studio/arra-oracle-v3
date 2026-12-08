/** host.auth: the session check core's feed, settings and vault routes make, for a plugin that cannot read the session itself. */
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { openSdkTestDb } from './_db.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
let members: typeof import('@/plugins/sdk/members.ts');
let session: typeof import('@/routes/auth/session.ts');
let scoped: typeof import('@/db/scoped-settings.ts');
beforeAll(async () => {
  env = await openSdkTestDb();
  members = await import('@/plugins/sdk/members.ts');
  session = await import('@/routes/auth/session.ts');
  scoped = await import('@/db/scoped-settings.ts');
});
afterEach(() => { scoped.setScopedSetting('auth_enabled', null); scoped.setScopedSetting('auth_local_bypass', null); });
afterAll(() => env.close());

const req = (headers: Record<string, string> = {}) => new Request('http://local/api/feed/', { headers });
const remote = { 'x-arra-peer-ip': '8.8.8.8' };

describe('host.auth.isAuthenticated', () => {
  test('auth switched off: everyone', () => {
    expect(members.createHostAuth().isAuthenticated(req(remote))).toBe(true);
  });

  test('auth on: a remote caller needs a valid session cookie, a local one is let in unless the bypass is off', () => {
    const auth = members.createHostAuth();
    scoped.setScopedSetting('auth_enabled', 'true');
    const cookie = `${session.SESSION_COOKIE_NAME}=${encodeURIComponent(session.generateSessionToken())}`;
    expect(auth.isAuthenticated(req(remote))).toBe(false);
    expect(auth.isAuthenticated(req({ ...remote, cookie: `other=1; ${cookie}` }))).toBe(true);
    expect(auth.isAuthenticated(req({ ...remote, cookie: `${session.SESSION_COOKIE_NAME}=v2.nope.nope` }))).toBe(false);
    expect(auth.isAuthenticated(req({ 'x-arra-peer-ip': '192.168.1.9' }))).toBe(true);
    scoped.setScopedSetting('auth_local_bypass', 'false');
    expect(auth.isAuthenticated(req({ 'x-arra-peer-ip': '192.168.1.9' }))).toBe(false);
    expect(auth.isAuthenticated(req({ 'x-arra-peer-ip': '192.168.1.9', cookie }))).toBe(true);
  });

  test('a session of another tenant is refused (the token carries its tenant)', async () => {
    const { runWithTenant } = await import('@/middleware/tenant.ts');
    scoped.setScopedSetting('auth_enabled', 'true');
    const token = runWithTenant('acme', () => session.generateSessionToken());
    const cookie = `${session.SESSION_COOKIE_NAME}=${token}`;
    expect(members.createHostAuth().isAuthenticated(req({ ...remote, cookie }))).toBe(false);
    expect(runWithTenant('acme', () => members.createHostAuth().isAuthenticated(req({ ...remote, cookie })))).toBe(true);
  });
});

describe('host.auth is only there when asked for', () => {
  test('needs: ["auth"] adds it, no needs does not', async () => {
    const { createHost } = await import('@/plugins/sdk/host.ts');
    const info = { name: 'p', version: '1.0.0', dir: '/p', config: {} };
    expect(createHost({ ...info, host: { needs: ['auth'] } }).auth?.isAuthenticated).toBeFunction();
    expect(createHost({ ...info, host: { needs: ['tenant'] } }).auth).toBeUndefined();
    expect(createHost(info).sdk.has('auth')).toBe(true);
  });
});
