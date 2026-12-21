// An admin (master token, or a login in ARRA_ADMIN_LOGINS) lists the space's members, switches scope and revokes; a person revokes their own.
import { beforeEach, expect, test } from 'bun:test';
import { isLiveMemberToken } from '@/connect/store.ts';
import { asLogin, asMaster, call, connect, mintFor, resetConnectTables } from '@tests/connect/kit';

beforeEach(resetConnectTables);

test('both kinds of admin list the members, without any secret', async () => {
  const token = await mintFor('ann@acme.test');
  for (const headers of [asMaster(), asLogin('boss@acme.test')]) {
    const { status, body } = await call(connect(), 'GET', '/api/connect/members', { headers });
    expect(status).toBe(200);
    expect(body.tenant).toBe('default');
    expect(body.members).toHaveLength(1);
    expect(body.members[0]).toMatchObject({ login: 'ann@acme.test', scope: 'read', revoked: false });
    expect(JSON.stringify(body)).not.toContain(token);
    expect(JSON.stringify(body)).not.toContain('token_hash');
  }
});

test('the admin switches read to write and revokes; the token stops working', async () => {
  const token = await mintFor('ann@acme.test');
  const id = (await call(connect(), 'GET', '/api/connect/members', { headers: asMaster() })).body.members[0].id;
  expect((await call(connect(), 'POST', `/api/connect/members/${id}/scope`, { headers: asMaster(), body: { scope: 'write' } })).body).toEqual({ id, scope: 'write' });
  expect((await call(connect(), 'GET', '/api/connect/members', { headers: asMaster() })).body.members[0].scope).toBe('write');
  expect((await call(connect(), 'POST', `/api/connect/members/${id}/revoke`, { headers: asMaster(), body: {} })).body).toEqual({ revoked: true, id, blocked: true }); // another person: blocked too
  expect(isLiveMemberToken(token)).toBe(false);
  expect((await call(connect(), 'POST', `/api/connect/members/${id}/revoke`, { headers: asMaster(), body: {} })).status).toBe(404);
});

test('a person revokes their own token, and a mint again keeps the scope an admin granted', async () => {
  const first = await mintFor('ann@acme.test');
  const id = (await call(connect(), 'GET', '/api/connect/me', { headers: asLogin('ann@acme.test') })).body.tokens[0].id;
  await call(connect(), 'POST', `/api/connect/members/${id}/scope`, { headers: asMaster(), body: { scope: 'write' } });
  const second = await call(connect(), 'POST', '/api/connect/token', { headers: asLogin('ann@acme.test'), body: {} });
  expect(second.body.scope).toBe('write');
  expect(isLiveMemberToken(first)).toBe(false);
  const ownId = (await call(connect(), 'GET', '/api/connect/me', { headers: asLogin('ann@acme.test') })).body.tokens[0].id;
  expect((await call(connect(), 'POST', `/api/connect/members/${ownId}/revoke`, { headers: asLogin('ann@acme.test'), body: {} })).status).toBe(200);
  expect(isLiveMemberToken(second.body.token)).toBe(false);
});
