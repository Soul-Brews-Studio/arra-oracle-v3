// POST /api/indexer/start and /stop run or stop the index of the shared store: admins only, whatever the body.
import { expect, test } from 'bun:test';
import { ADMIN_ENV, SPACE, TENANTS_ONLY_ENV, asLogin, asMaster, get, post } from './admin-kit.ts';

for (const path of ['/api/indexer/start', '/api/indexer/stop']) {
  test(`${path}: a space token is 403`, async () => {
    expect((await post(TENANTS_ONLY_ENV, path, {}, SPACE)).status).toBe(403);
  });
  test(`${path}: no credential on a configured server is 401`, async () => {
    expect((await post(TENANTS_ONLY_ENV, path, {})).status).toBe(401);
  });
  test(`${path}: master and an admin login pass the gate`, async () => {
    expect((await post(ADMIN_ENV, path, {}, asMaster())).status).toBe(200);
    expect((await post(ADMIN_ENV, path, {}, asLogin('boss@acme.test'))).status).toBe(200);
  });
  test(`${path}: a non-admin login is 403`, async () => {
    expect((await post(ADMIN_ENV, path, {}, asLogin('guest@acme.test'))).status).toBe(403);
  });
}

test('a read (GET /api/indexer/progress) stays open to a space token', async () => {
  expect((await get(TENANTS_ONLY_ENV, '/api/indexer/progress', SPACE)).status).toBe(200);
});
