// The stdio MCP proxy sends the master Bearer and an X-Oracle-Tenant-Token together: the master wins (the admin check runs first).
import { expect, test } from 'bun:test';
import { ADMIN_ENV, asMaster, write } from './admin-kit.ts';

test('master Bearer plus a tenant token header is still admin', async () => {
  const res = await write(ADMIN_ENV, { ...asMaster(), 'x-oracle-tenant-token': 'acme-secret' });
  expect(res.status).toBe(200);
});
