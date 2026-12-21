// A tailnet login listed in ARRA_ADMIN_LOGINS (Nat in Studio) may write, same-origin or with no browser headers.
import { expect, test } from 'bun:test';
import { ADMIN_ENV, asLogin, write } from './admin-kit.ts';

test('an admin login with no body and no content-type is allowed', async () => {
  expect((await write(ADMIN_ENV, asLogin('boss@acme.test'))).status).toBe(200);
});

test('an admin login from the same origin is allowed', async () => {
  const res = await write(ADMIN_ENV, { ...asLogin('boss@acme.test'), 'sec-fetch-site': 'same-origin' });
  expect(res.status).toBe(200);
});
