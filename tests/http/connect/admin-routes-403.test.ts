// The member routes are admin only: a person who is not an admin gets 403 on the list, the scope switch and the invite; anonymous gets 401.
import { beforeEach, expect, test } from 'bun:test';
import { LOOPBACK, asLogin, call, connect, mintFor, resetConnectTables } from '@tests/connect/kit';

beforeEach(resetConnectTables);

test('a signed-in non-admin: 403 on list, scope and invites', async () => {
  const app = connect();
  await mintFor('ann@acme.test');
  const headers = asLogin('ann@acme.test');
  expect((await call(app, 'GET', '/api/connect/members', { headers })).status).toBe(403);
  expect((await call(app, 'POST', '/api/connect/members/mt_x/scope', { headers, body: { scope: 'write' } })).status).toBe(403);
  expect((await call(app, 'POST', '/api/connect/invites', { headers, body: {} })).status).toBe(403);
});

test('someone else\'s token cannot be revoked by a non-admin', async () => {
  const app = connect();
  await mintFor('bob@acme.test');
  const bobId = (await call(app, 'GET', '/api/connect/me', { headers: asLogin('bob@acme.test') })).body.tokens[0].id;
  expect((await call(app, 'POST', `/api/connect/members/${bobId}/revoke`, { headers: asLogin('ann@acme.test'), body: {} })).status).toBe(403);
});

test('anonymous: 401', async () => {
  expect((await call(connect(), 'GET', '/api/connect/members', { headers: LOOPBACK })).status).toBe(401);
});

test('a wrong bearer is not an admin: 403', async () => {
  expect((await call(connect(), 'GET', '/api/connect/members', { headers: { authorization: 'Bearer not-the-master' } })).status).toBe(403);
});
