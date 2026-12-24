// An admin unblocks a person by any of their token ids: they may connect again, and the list no longer shows them blocked.
import { beforeEach, expect, test } from 'bun:test';
import { asLogin, asMaster, call, connect, memberIdOf, mintFor, resetConnectTables } from '@tests/connect/kit';

beforeEach(resetConnectTables);

test('blocked, then unblocked: Connect works again', async () => {
  await mintFor('ann@acme.test');
  const id = await memberIdOf('ann@acme.test');
  await call(connect(), 'POST', `/api/connect/members/${id}/revoke`, { headers: asMaster(), body: {} });
  expect((await call(connect(), 'POST', '/api/connect/token', { headers: asLogin('ann@acme.test'), body: {} })).status).toBe(403);
  const unblocked = await call(connect(), 'POST', `/api/connect/members/${id}/unblock`, { headers: asLogin('boss@acme.test'), body: {} });
  expect(unblocked.body).toEqual({ unblocked: true, id, login: 'ann@acme.test' });
  expect((await call(connect(), 'POST', '/api/connect/token', { headers: asLogin('ann@acme.test'), body: {} })).status).toBe(200);
  expect((await call(connect(), 'GET', '/api/connect/members', { headers: asMaster() })).body.blocked).toEqual([]);
});

test('unblocking someone who is not blocked is a 404', async () => {
  await mintFor('ann@acme.test');
  expect((await call(connect(), 'POST', `/api/connect/members/${await memberIdOf('ann@acme.test')}/unblock`, { headers: asMaster(), body: {} })).status).toBe(404);
});
