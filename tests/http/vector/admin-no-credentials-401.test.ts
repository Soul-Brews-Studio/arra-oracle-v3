// A server with tenant tokens and a caller who brings nothing: 401, for every write.
import { expect, test } from 'bun:test';
import { TENANTS_ONLY_ENV, write } from './admin-kit.ts';

test('a write with no credential is 401', async () => {
  const res = await write(TENANTS_ONLY_ENV);
  expect(res.status).toBe(401);
  expect(res.body.error).toContain('Admins only');
});
