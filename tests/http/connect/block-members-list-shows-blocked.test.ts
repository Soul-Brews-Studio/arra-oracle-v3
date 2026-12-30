// The admin's members list says who is blocked: a flag on each of their rows and the blocked logins with when and by whom.
import { beforeEach, expect, test } from 'bun:test';
import { asLogin, asMaster, call, connect, memberIdOf, mintFor, resetConnectTables } from '@tests/connect/kit';

beforeEach(resetConnectTables);

test('Ann is listed as blocked by the admin who removed her; Bob is not', async () => {
  await mintFor('ann@acme.test');
  await mintFor('bob@acme.test');
  await call(connect(), 'POST', `/api/connect/members/${await memberIdOf('ann@acme.test')}/revoke`, { headers: asLogin('boss@acme.test'), body: {} });
  const { body } = await call(connect(), 'GET', '/api/connect/members', { headers: asMaster() });
  const byLogin = Object.fromEntries(body.members.map((m: { login: string; blocked: boolean }) => [m.login, m.blocked]));
  expect(byLogin).toEqual({ 'ann@acme.test': true, 'bob@acme.test': false });
  expect(body.blocked).toHaveLength(1);
  expect(body.blocked[0]).toMatchObject({ login: 'ann@acme.test', blocked_by: 'boss@acme.test' });
  expect(typeof body.blocked[0].blocked_at).toBe('number');
});
