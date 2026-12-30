// With neither a Tailscale identity nor a valid invite, there is no token: 401 and a message that says what to do.
import { beforeEach, expect, test } from 'bun:test';
import { db, memberTokens } from '@/db/index.ts';
import { LOOPBACK, call, connect, resetConnectTables } from '@tests/connect/kit';

beforeEach(resetConnectTables);

test('no identity and no invite: 401, nothing minted', async () => {
  const { status, body } = await call(connect(), 'POST', '/api/connect/token', { headers: LOOPBACK, body: {} });
  expect(status).toBe(401);
  expect(body.error).toContain('invite');
  expect(db.select().from(memberTokens).all()).toHaveLength(0);
});

test('identity headers from a non-loopback peer do not count', async () => {
  const headers = { 'x-arra-peer-ip': '198.51.100.7', 'tailscale-user-login': 'ann@acme.test' };
  expect((await call(connect(), 'POST', '/api/connect/token', { headers, body: {} })).status).toBe(401);
});

test('a wrong invite code is 401, and an invite without a name is 400', async () => {
  expect((await call(connect(), 'POST', '/api/connect/token', { headers: LOOPBACK, body: { invite: 'arra_i_nope', name: 'Zed' } })).status).toBe(401);
  expect((await call(connect(), 'POST', '/api/connect/token', { headers: LOOPBACK, body: { invite: 'arra_i_nope' } })).status).toBe(400);
});

test('an admin master token alone is not an identity: still 401', async () => {
  const { status } = await call(connect(), 'POST', '/api/connect/token', { headers: { ...LOOPBACK, authorization: 'Bearer master-token-for-tests' }, body: {} });
  expect(status).toBe(401);
});
