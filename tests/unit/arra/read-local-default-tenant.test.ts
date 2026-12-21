// #3313: readLocal (GET /api/arra/read, oracle_vault read) had no tenant clause, so a caller with no tenant read any
// tenant's note by id. No tenant context reads the default tenant only; a named tenant still reads its own.
import { expect, test } from 'bun:test';
import { dbMod } from '@tests/_support/arra-hub-tenant-kit.ts';
const { readLocal } = await import('@/arra/search.ts');
const { runWithTenant } = await import('@/middleware/tenant.ts');

test('no tenant: readLocal returns the default tenant\'s note and not cedar\'s', () => {
  expect(readLocal(dbMod.sqlite, 'hub:acme:self-note')?.id).toBe('hub:acme:self-note');
  expect(readLocal(dbMod.sqlite, 'hub:acme:cedar-note')).toBeNull();
  expect(runWithTenant('cedar', () => readLocal(dbMod.sqlite, 'hub:acme:cedar-note'))?.id).toBe('hub:acme:cedar-note');
});
