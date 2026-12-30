// #3388: an ARRA_ADMIN_LOGINS login relayed by tailscale serve (loopback peer, tailnet Host) is an admin: its write
// under a new space id works and makes the row. Another login on the same path is not, and neither is the admin's
// login when the browser says the write came from another site.
import { expect, test } from 'bun:test';
import { ADMIN_LOGIN, adminLogin, asSpace, mount } from '@tests/_support/space-create-kit.ts';

const server = await mount({ ARRA_ADMIN_LOGINS: ADMIN_LOGIN });

test('a login that is not listed is refused', async () => {
  const res = await server.learn({ ...asSpace('login-co'), ...adminLogin(), 'tailscale-user-login': 'guest@acme.test' });
  expect(res.status, res.text).toBe(403);
  expect(server.rows('login-co')).toEqual([0, 0]);
});

test('the admin login from another site is refused', async () => {
  const res = await server.learn({ ...asSpace('login-co'), ...adminLogin(), 'sec-fetch-site': 'cross-site' });
  expect(res.status, res.text).toBe(403);
  expect(server.rows('login-co')).toEqual([0, 0]);
});

test('the admin login writes the first note of a new space', async () => {
  const res = await server.learn({ ...asSpace('login-co'), ...adminLogin() });
  expect(res.status, res.text).toBe(200);
  expect(server.rows('login-co')).toEqual([1, 1]);
});
