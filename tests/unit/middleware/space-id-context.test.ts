// A tenant context always carries the canonical id, whoever started it (a stored row, a CLI env, a member token) (#3388).
import { expect, test } from 'bun:test';
import { activeTenantId, currentTenantId, runWithTenant, tenantDataPath } from '@/middleware/tenant.ts';

test('runWithTenant lowercases the id', () => {
  expect(runWithTenant('Blue', () => currentTenantId())).toBe('blue');
  expect(runWithTenant('Default', () => activeTenantId())).toBe('default');
  expect(runWithTenant(undefined, () => currentTenantId())).toBeUndefined();
});

test('a space has one data directory name, whatever case named it', () => {
  const lower = runWithTenant('blue', () => tenantDataPath('/data/arra-nowhere/custom-menu.json'));
  expect(lower).toBe('/data/arra-nowhere/tenants/blue/custom-menu.json');
  expect(runWithTenant('BLUE', () => tenantDataPath('/data/arra-nowhere/custom-menu.json'))).toBe(lower);
});
