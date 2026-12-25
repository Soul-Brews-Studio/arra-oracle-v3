// #3313: the hub half of the grouped search (GET /api/arra/search, oracle_vault search) had no tenant clause, so a
// caller with no tenant got every tenant's synced hub rows. No tenant context reads the default tenant only.
import { expect, test } from 'bun:test';
import { dbMod, TERM } from '@tests/_support/arra-hub-tenant-kit.ts';
const { groupedSearch } = await import('@/arra/search.ts');

test('no tenant: shared: search returns the default tenant\'s hub rows only', async () => {
  const res = await groupedSearch(dbMod.sqlite, `shared:${TERM}`);
  const ids = res.groups.flatMap((group) => group.results.map((hit) => hit.id));
  expect(ids).toContain('hub:acme:self-note');
  expect(ids).not.toContain('hub:acme:cedar-note');
});
