// The login is ambient (tailscale adds it for the browser), so a page on another site must not act as the admin.
import { expect, test } from 'bun:test';
import { ADMIN_ENV, asLogin, write } from './admin-kit.ts';

test('an admin login with sec-fetch-site: cross-site is 403', async () => {
  const res = await write(ADMIN_ENV, { ...asLogin('boss@acme.test'), 'sec-fetch-site': 'cross-site' });
  expect(res.status).toBe(403);
});

test('an admin login whose Origin is another host is 403', async () => {
  const res = await write(ADMIN_ENV, { 'x-arra-peer-ip': '127.0.0.1', 'tailscale-user-login': 'boss@acme.test', origin: 'https://evil.test', host: 'box.tail1234.ts.net' }); // a Host the relay carries; any other Host has no login at all (#3388)
  expect(res.status).toBe(403);
});

test('the master Bearer is not ambient, so cross-site does not matter', async () => {
  const res = await write(ADMIN_ENV, { authorization: `Bearer ${ADMIN_ENV.ORACLE_MCP_HTTP_TOKEN}`, 'sec-fetch-site': 'cross-site' });
  expect(res.status).toBe(200);
});
