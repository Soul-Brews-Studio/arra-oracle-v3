// GET /api/search with X-Oracle-Tenant: * (Studio's "Everything", #3299) finds matches in every space, and each hit
// says which space it came from. One tenant's search still finds only that tenant's notes.
import { expect, test } from 'bun:test';
import { ask, COUNTS, EVERYTHING, TERM } from '@tests/_support/all-spaces-kit.ts';

test('a keyword search over every space finds every space\'s notes, each hit with its tenant', async () => {
  const { status, body } = await ask(`/api/search?q=${TERM}&mode=fts&limit=100`, EVERYTHING);
  expect(status).toBe(200);
  expect(body.total).toBe(18);
  const tenants = new Map<string, number>();
  for (const hit of body.results) tenants.set(hit.tenant, (tenants.get(hit.tenant) ?? 0) + 1);
  expect(Object.fromEntries(tenants)).toEqual(COUNTS);
});

test('one tenant\'s search is unchanged: its own notes only', async () => {
  const { body } = await ask(`/api/search?q=${TERM}&mode=fts&limit=100`, { 'X-Oracle-Tenant': 'cedar' });
  expect(body.total).toBe(COUNTS.cedar);
  expect(body.results.every((hit: { id: string }) => hit.id.startsWith('cedar-'))).toBe(true);
});
