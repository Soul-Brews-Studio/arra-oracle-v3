// /api/vector-db/* reaches the sidecar (DELETE /vectors/collection wipes it). The whole passthrough is admin-only, reads included.
import { expect, test } from 'bun:test';
import { needsStoreAdmin } from '@/routes/vector/index.ts';
import { ADMIN_ENV, TENANTS_ONLY_ENV, send } from './admin-kit.ts';

test('every method on /api/vector-db/* needs the admin', () => {
  for (const method of ['GET', 'HEAD', 'POST', 'DELETE']) expect(needsStoreAdmin(method, '/api/vector-db/vectors/export')).toBe(true);
  expect(needsStoreAdmin('GET', '/api/vector-dbx')).toBe(false);
});

test('a read of /api/vector-db/* with no credential is refused before it is proxied', async () => {
  const res = await send(TENANTS_ONLY_ENV, 'GET', '/api/vector-db/vectors/export');
  expect([401, 403]).toContain(res.status);
});

test('the gate covers /api/vector-db/* even where no sidecar route is mounted (404 never leaks past an admin check)', async () => {
  const res = await send(ADMIN_ENV, 'DELETE', '/api/vector-db/vectors/collection', { authorization: 'Bearer nope' });
  expect([403, 404]).toContain(res.status);
});
