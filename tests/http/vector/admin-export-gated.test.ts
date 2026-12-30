// GET /api/vector/export streams every tenant's text (no tenant filter), so a read of it is admin-only too.
import { expect, test } from 'bun:test';
import { TENANTS_ONLY_ENV, asMaster, send } from './admin-kit.ts';

for (const path of ['/api/vector/export', '/api/vector/export/formats', '/api/vector/export/progress']) {
  test(`GET ${path} with no credential is refused`, async () => {
    expect((await send(TENANTS_ONLY_ENV, 'GET', path)).status).toBe(401);
  });
}

test('GET /api/vector/export with a tenant token is 403', async () => {
  const res = await send(TENANTS_ONLY_ENV, 'GET', '/api/vector/export', { 'x-oracle-tenant': 'acme', 'x-oracle-tenant-token': 'acme-secret' });
  expect(res.status).toBe(403);
});

test('GET /api/vector/export/formats with the master Bearer is answered', async () => {
  const res = await send({ ...TENANTS_ONLY_ENV, ORACLE_MCP_HTTP_TOKEN: 'm' }, 'GET', '/api/vector/export/formats', { authorization: 'Bearer m' });
  expect(res.status).toBe(200);
});
