// Connect's admin buttons take an admin's login from Studio's own page only (src/server/login-writes.ts). A person's own token: own-token-from-studio.test.ts.
import { expect, test } from 'bun:test';
import { asLogin, asMaster, call, connect } from '@tests/connect/kit.ts';

const plain = (login: string) => ({ 'x-arra-peer-ip': '127.0.0.1', 'tailscale-user-login': login });

test('an invite by the login alone is refused with the reason; from Studio, and with the master token, it is made', async () => {
  const ask = (headers: Record<string, string>) => call(connect(), 'POST', '/api/connect/invites', { headers, body: { scope: 'read' } });
  const refused = await ask(plain('boss@acme.test'));
  expect([refused.status, refused.body.error]).toEqual([403, expect.stringContaining('send the master token')]);
  for (const headers of [asLogin('boss@acme.test'), asMaster()]) expect((await ask(headers)).status).toBe(200);
});

test('the list of members is a read: the login alone opens it', async () => {
  expect((await call(connect(), 'GET', '/api/connect/members', { headers: plain('boss@acme.test') })).status).toBe(200);
});
