// ARRA_CONNECT_SPACES limits the spaces a person may join by themselves; an admin or an invite is not limited.
import { beforeEach, expect, test } from 'bun:test';
import { asLogin, asMaster, call, connect, ENV, resetConnectTables } from '@tests/connect/kit';

beforeEach(resetConnectTables);
const env = { ...ENV, ARRA_CONNECT_SPACES: 'acme, default' };
const mint = (headers: Record<string, string>, body: unknown = {}) => call(connect(env), 'POST', '/api/connect/token', { headers, body });

test('a listed space mints, an unlisted one is 403', async () => {
  expect((await mint({ ...asLogin('ann@acme.test'), 'x-oracle-tenant': 'acme' })).status).toBe(200);
  const refused = await mint({ ...asLogin('ann@acme.test'), 'x-oracle-tenant': 'private' });
  expect(refused.status).toBe(403);
  expect(refused.body.error).toContain('not open to join');
});

test('an admin login is not limited', async () => {
  expect((await mint({ ...asLogin('boss@acme.test'), 'x-oracle-tenant': 'private' })).status).toBe(200);
});

test('an invite to an unlisted space still works', async () => {
  const inv = await call(connect(env), 'POST', '/api/connect/invites', { headers: { ...asMaster(), 'x-oracle-tenant': 'private' }, body: {} });
  expect(inv.status).toBe(200);
  const used = await call(connect(env), 'POST', '/api/connect/token', { headers: { 'x-arra-peer-ip': '127.0.0.1' }, body: { invite: inv.body.code, name: 'Guest' } });
  expect(used.status).toBe(200);
  expect(used.body.tenant).toBe('private');
});

test('unset = every space, as before', async () => {
  expect((await call(connect(), 'POST', '/api/connect/token', { headers: { ...asLogin('ann@acme.test'), 'x-oracle-tenant': 'private' }, body: {} })).status).toBe(200);
});

test('a space listed with a capital letter is the same space (#3388)', async () => {
  const listed = { ...ENV, ARRA_CONNECT_SPACES: 'Blue, Acme' };
  for (const space of ['blue', 'Blue', 'ACME']) {
    expect((await call(connect(listed), 'POST', '/api/connect/token', { headers: { ...asLogin('ann@acme.test'), 'x-oracle-tenant': space }, body: {} })).status).toBe(200);
  }
  expect((await call(connect(listed), 'POST', '/api/connect/token', { headers: { ...asLogin('ann@acme.test'), 'x-oracle-tenant': 'cedar' }, body: {} })).status).toBe(403);
});
