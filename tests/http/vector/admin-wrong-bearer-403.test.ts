// A Bearer that is not the master token is a 403, not a 401: the caller did identify itself.
import { expect, test } from 'bun:test';
import { ADMIN_ENV, write } from './admin-kit.ts';

test('a write with the wrong Bearer is 403', async () => {
  const res = await write(ADMIN_ENV, { authorization: 'Bearer not-the-master' });
  expect(res.status).toBe(403);
});
