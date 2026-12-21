// An all-spaces search (#3299) writes no search_log row: that row would hold every tenant's ids and snippets, and
// filed under the default tenant it would show them to anyone who reads only that space (GET /api/logs).
import { expect, test } from 'bun:test';
import { askFull, EVERYTHING, TERM } from '@tests/_support/all-spaces-kit.ts';

test('after an Everything search, the default space\'s search log holds nothing from another space', async () => {
  const search = await askFull(`/api/v1/search?q=${TERM}&mode=fts&limit=50`, EVERYTHING);
  expect(search.status).toBe(200);
  expect(search.text).toContain('blue-0'); // the search itself did reach the other spaces
  const logs = await askFull('/api/v1/logs?limit=50', { 'X-Oracle-Tenant': 'default' });
  expect(logs.status).toBe(200);
  for (const other of ['blue-', 'cedar-', `${TERM} note`]) expect(logs.text).not.toContain(other);
});
