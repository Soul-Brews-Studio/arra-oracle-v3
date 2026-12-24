// GET /api/connect/me for someone nobody can identify: identity null, no tokens, not an admin.
import { expect, test } from 'bun:test';
import { LOOPBACK, asMaster, call, connect } from '@tests/connect/kit';

test('anonymous', async () => {
  expect((await call(connect(), 'GET', '/api/connect/me', { headers: LOOPBACK })).body).toEqual({ identity: null, isAdmin: false, storeAdmin: false, tenant: 'default', tokens: [] });
});

test('the master token makes an admin, not a person', async () => {
  expect((await call(connect(), 'GET', '/api/connect/me', { headers: { ...LOOPBACK, ...asMaster() } })).body).toMatchObject({ identity: null, isAdmin: true });
});
