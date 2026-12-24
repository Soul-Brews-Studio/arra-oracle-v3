// A tenant token opens one space, never the shared store.
import { expect, test } from 'bun:test';
import { TENANTS_ONLY_ENV, write } from './admin-kit.ts';

test('a write carrying only X-Oracle-Tenant-Token is 403', async () => {
  const res = await write(TENANTS_ONLY_ENV, { 'x-oracle-tenant': 'acme', 'x-oracle-tenant-token': 'acme-secret' });
  expect(res.status).toBe(403);
});
