// POST /api/settings/ writes the password, auth switch and locale of the space the request names. A named space keeps control of its own;
// the default space (no header) is the owner's and needs an admin. The store-wide tool switch stays admin-only for everyone (#3388).
import { expect, test } from 'bun:test';
import { createSettingsRoutes } from '@/routes/settings/index.ts';
import { TENANTS_ONLY_ENV, send } from './kit.ts';

const ACME = { 'x-oracle-tenant': 'acme', 'x-oracle-tenant-token': 'acme-secret' };

test('POST /api/settings/ for a named space passes the admin gate', async () => {
  const { status } = await send(createSettingsRoutes(TENANTS_ONLY_ENV), 'POST', '/api/settings/', ACME, { locale: 'th' });
  expect([401, 403]).not.toContain(status);
});

test('POST /api/settings/ for the default space (no header, or default named) is still admin only', async () => {
  for (const headers of [{}, { 'x-oracle-tenant': 'default' }]) {
    expect((await send(createSettingsRoutes(TENANTS_ONLY_ENV), 'POST', '/api/settings/', headers, { locale: 'th' })).status).toBe(401);
  }
});

test('the tool switch is store-wide even with a space named', async () => {
  expect((await send(createSettingsRoutes(TENANTS_ONLY_ENV), 'POST', '/api/settings/tools/toggle', ACME, {})).status).toBe(403);
  expect((await send(createSettingsRoutes(TENANTS_ONLY_ENV), 'PUT', '/api/settings/tools', ACME, {})).status).toBe(403);
});
