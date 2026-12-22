// #3388: the VECTOR_URL branch of handleSearch: a named space keeps only what it owns, not the remote's rowless default vectors.
import { afterAll, expect, test } from 'bun:test';
import { handleSearch, stopRemote } from '@tests/_support/vector-proxy-kit.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

afterAll(() => stopRemote());

test('named tenant: owned ids only, no rowless or default hit', async () => {
  const res = await runWithTenant('cedar', () => handleSearch('note', 'all', 20, 0, 'vector'));
  expect(res.results.map((r) => r.id)).toEqual(['cedar-1']);
});

test('no header: the default rule keeps a rowless vector but never another space or a private one', async () => {
  const ids = (await handleSearch('note', 'all', 20, 0, 'vector')).results.map((r) => r.id);
  expect(ids).toContain('def-1');
  expect(ids).toContain('rowless-1');
  expect(ids).not.toContain('cedar-1');
  expect(ids).not.toContain('relic-1');
});
