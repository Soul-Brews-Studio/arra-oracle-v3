/** /api/arra/search for a named space reads that space's notes, not the default space's (#3433). */
import { expect, test } from 'bun:test';
import '@tests/http/search/_tenant-vector-fixture.ts';
import { sqlite } from '@/db/index.ts';

const { groupedSearch } = await import('@/arra/search.ts');
const { runWithTenant } = await import('@/middleware/tenant.ts');

test('the self group of a named space holds its keyword hit and no other space', async () => {
  const answer = await runWithTenant('library', () => groupedSearch(sqlite, 'self:wombat', 10));
  const ids = answer.groups[0].results.map((r) => r.id);
  expect(ids).toContain('lib-keyword');
  expect(ids.filter((id) => !id.startsWith('lib-'))).toEqual([]);
});
