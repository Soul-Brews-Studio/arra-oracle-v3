// #3313 changed what a read with NO tenant header sees (the default tenant). A request that names its tenant, with
// that tenant's token, still reads that tenant's notes and nobody else's.
import { afterEach, expect, test } from 'bun:test';
import { ask, COUNTS, TERM } from '@tests/_support/all-spaces-kit.ts';

const saved = process.env.ORACLE_TENANT_TOKENS;
afterEach(() => { if (saved === undefined) delete process.env.ORACLE_TENANT_TOKENS; else process.env.ORACLE_TENANT_TOKENS = saved; });

test('X-Oracle-Tenant with its token reads that tenant only, on list and search', async () => {
  process.env.ORACLE_TENANT_TOKENS = 'cedar=cedar-token,blue-river=blue-token';
  const headers = { 'X-Oracle-Tenant': 'cedar', 'X-Oracle-Tenant-Token': 'cedar-token' };
  const list = await ask('/api/list?limit=100', headers);
  expect(list.status).toBe(200);
  expect(list.body.total).toBe(COUNTS.cedar);
  expect(list.body.results.every((row: { id: string }) => row.id.startsWith('cedar-'))).toBe(true);
  const search = await ask(`/api/search?q=${TERM}&mode=fts&limit=100`, headers);
  expect(search.body.total).toBe(COUNTS.cedar);
  expect(search.body.results.every((hit: { id: string }) => hit.id.startsWith('cedar-'))).toBe(true);
  expect((await ask('/api/list', { 'X-Oracle-Tenant': 'cedar' })).status).toBe(400); // no token: refused, as before
});
