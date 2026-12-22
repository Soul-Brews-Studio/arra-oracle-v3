// POST /api/settings/, PUT /api/settings/tools and POST /api/settings/tools/toggle change the whole store: admins only (#3388).
import { expect, test } from 'bun:test';
import { createSettingsRoutes } from '@/routes/settings/index.ts';
import { ADMIN_ENV, SPACE, TENANTS_ONLY_ENV, asLogin, asMaster, send } from './kit.ts';

const WRITES: Array<[string, string]> = [['POST', '/api/settings/'], ['PUT', '/api/settings/tools'], ['POST', '/api/settings/tools/toggle']];

for (const [method, path] of WRITES) {
  test(`${method} ${path}: a space token is 403`, async () => {
    expect((await send(createSettingsRoutes(TENANTS_ONLY_ENV), method, path, SPACE, {})).status).toBe(403);
  });
  test(`${method} ${path}: no credential on a configured server is 401`, async () => {
    expect((await send(createSettingsRoutes(TENANTS_ONLY_ENV), method, path, {}, {})).status).toBe(401);
  });
  test(`${method} ${path}: a non-admin tailnet login is 403`, async () => {
    expect((await send(createSettingsRoutes(ADMIN_ENV), method, path, asLogin('guest@acme.test'), {})).status).toBe(403);
  });
  test(`${method} ${path}: master and an admin login pass the gate`, async () => {
    for (const headers of [asMaster(), asLogin('boss@acme.test')]) {
      const { status } = await send(createSettingsRoutes(ADMIN_ENV), method, path, headers, {});
      expect([401, 403]).not.toContain(status);
    }
  });
}

test('reads stay open to a space token', async () => {
  expect((await send(createSettingsRoutes(TENANTS_ONLY_ENV), 'GET', '/api/settings/', SPACE)).status).toBe(200);
  expect((await send(createSettingsRoutes(TENANTS_ONLY_ENV), 'GET', '/api/settings/tools', SPACE)).status).toBe(200);
});
