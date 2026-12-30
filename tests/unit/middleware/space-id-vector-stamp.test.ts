// A vector's tenant_id stamp is read in the canonical form, so a stamp an earlier build wrote as `Blue` is `blue`'s (#3388).
import { expect, test } from 'bun:test';
import { tenantOfMetadata } from '@/search/default-tenant-hits.ts';

test('the stamp is lowercased; no stamp stays no stamp', () => {
  expect(tenantOfMetadata({ tenant_id: 'Blue' })).toBe('blue');
  expect(tenantOfMetadata({ tenantId: 'blue' })).toBe('blue');
  expect(tenantOfMetadata({})).toBeUndefined();
});
