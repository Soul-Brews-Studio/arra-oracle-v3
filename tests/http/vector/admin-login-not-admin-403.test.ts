// A tailnet login that is not an admin gets a 403 that names it.
import { expect, test } from 'bun:test';
import { ADMIN_ENV, asLogin, write } from './admin-kit.ts';

test('a non-admin login is 403 and named', async () => {
  const res = await write(ADMIN_ENV, asLogin('guest@acme.test'));
  expect(res.status).toBe(403);
  expect(res.body.error).toContain('guest@acme.test');
});
