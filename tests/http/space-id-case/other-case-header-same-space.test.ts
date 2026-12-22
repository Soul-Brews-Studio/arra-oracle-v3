// A space id in another case is the same space (#3388): `Cedar` with cedar's token reads cedar's notes, not an empty third space.
import { afterEach, expect, test } from 'bun:test';
import { ask, COUNTS, OLD_CASE_NOTES, restoreTokens, tokens } from '@tests/_support/space-case-kit.ts';

afterEach(restoreTokens);

test('X-Oracle-Tenant: CEDAR with cedar\'s token lists what cedar lists', async () => {
  tokens('cedar=cedar-token');
  const lower = await ask('/api/list?limit=100', { 'X-Oracle-Tenant': 'cedar', 'X-Oracle-Tenant-Token': 'cedar-token' });
  const upper = await ask('/api/list?limit=100', { 'X-Oracle-Tenant': 'CEDAR', 'X-Oracle-Tenant-Token': 'cedar-token' });
  expect(upper.status).toBe(200);
  expect(upper.body.total).toBe(COUNTS.cedar + OLD_CASE_NOTES);
  expect(upper.body.results.map((row: { id: string }) => row.id).sort()).toEqual(lower.body.results.map((row: { id: string }) => row.id).sort());
});
