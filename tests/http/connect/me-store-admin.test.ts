// GET /api/connect/me says storeAdmin: true for an admin and for the open-local owner, false for anyone else, so Studio hides write buttons (#3388).
import { expect, test } from 'bun:test';
import { ENV, LOOPBACK, asLogin, asMaster, call, connect } from '@tests/connect/kit.ts';

const me = (headers: Record<string, string>, env: Record<string, string | undefined> = ENV) => call(connect(env), 'GET', '/api/connect/me', { headers });

test('an admin login and the master token are storeAdmin', async () => {
  expect((await me(asLogin('boss@acme.test'))).body.storeAdmin).toBe(true);
  expect((await me(asMaster())).body.storeAdmin).toBe(true);
});

test('a person who is not an admin is not', async () => {
  const { body } = await me(asLogin('guest@acme.test'));
  expect(body.isAdmin).toBe(false);
  expect(body.storeAdmin).toBe(false);
});

test('open local mode: the owner at the keyboard is storeAdmin, a relayed tailnet login is not', async () => {
  expect((await me(LOOPBACK, {})).body.storeAdmin).toBe(true);
  expect((await me(asLogin('guest@acme.test'), {})).body.storeAdmin).toBe(false);
});
