/** /api/health reads entity coverage through a one-minute cache (1.8 s per read on a 328k-doc hub). */
import { expect, test } from 'bun:test';
import { cachedEntityCoverageStats } from '../entity-coverage.ts';

test('a second read inside the minute is the same object; after it, a fresh read', () => {
  const first = cachedEntityCoverageStats('cache-test', 1_000_000);
  expect(cachedEntityCoverageStats('cache-test', 1_000_000 + 59_000)).toBe(first);
  expect(cachedEntityCoverageStats('cache-test', 1_000_000 + 61_000)).not.toBe(first);
});

test('tenants are cached apart', () => {
  const a = cachedEntityCoverageStats('tenant-a', 5_000_000);
  expect(cachedEntityCoverageStats('tenant-b', 5_000_000)).not.toBe(a);
});
