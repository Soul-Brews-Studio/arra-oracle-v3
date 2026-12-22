/** #3388: createStoreForModel opens the store outside any tenant, so a named run writes the base path, not tenants/<id>/. */
import { expect, mock, test } from 'bun:test';
import { currentTenantId, runWithTenant } from '@/middleware/tenant.ts';

const seen: Array<string | null> = [];
const real = await import('@/vector/factory.ts');
mock.module('@/vector/factory.ts', () => ({
  ...real,
  getVectorStoreConfigByModel: () => ({}),
  createVectorStore: () => { seen.push(currentTenantId() ?? null); return {}; },
}));
const { localVectorOperations } = await import('@/server/vector-operations.ts');

test('a store made inside a named request is built with no tenant, so tenantDataPath leaves the base path', () => {
  runWithTenant('acme', () => localVectorOperations.createStoreForModel('any'));
  expect(seen).toEqual([null]);
});
