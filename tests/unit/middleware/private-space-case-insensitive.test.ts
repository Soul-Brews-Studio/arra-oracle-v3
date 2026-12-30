/** #3383: tenantDataPath on macOS makes tenants/RELIC == tenants/relic, so 'RELIC' must be treated as the private space. */
import { expect, test } from 'bun:test';
import { isPrivateSpace } from '@/middleware/private-spaces.ts';
import { validateTenantToken } from '@/middleware/tenant.ts';

test('isPrivateSpace matches a case variant of a private id', () => {
  expect(isPrivateSpace('RELIC', 'relic')).toBe(true);
  expect(isPrivateSpace('Relic', 'relic')).toBe(true);
  expect(isPrivateSpace('relic', 'relic')).toBe(true);
  expect(isPrivateSpace('relics', 'relic')).toBe(false);
  expect(isPrivateSpace(undefined, 'relic')).toBe(false);
});

test("a case variant needs the private space's own token, not '*'", () => {
  const prev = process.env.ORACLE_PRIVATE_SPACES;
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  try {
    const headers = new Headers({ 'X-Oracle-Tenant-Token': 'star' });
    expect(() => validateTenantToken(headers, 'RELIC', { '*': 'star' })).toThrow(/private space/);
  } finally {
    if (prev === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = prev;
  }
});
