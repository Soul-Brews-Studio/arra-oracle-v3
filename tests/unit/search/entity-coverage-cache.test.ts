/** /api/health reads entity coverage through a one-minute cache per tenant. Here the count runs in place (no
 *  worker); the worker rule is tests/db/background-count.test.ts, the worker itself tests/db/count-worker.test.ts. */
process.env.ORACLE_COUNT_WORKER = '0';
import { expect, test } from 'bun:test';
import { cachedEntityCoverageStats } from '@/search/entity-coverage.ts';

test('inside the minute the same object; after it, a fresh count', () => {
  const first = cachedEntityCoverageStats('cache-test', 1_000_000);
  expect(cachedEntityCoverageStats('cache-test', 1_000_000 + 59_000)).toBe(first);
  expect(cachedEntityCoverageStats('cache-test', 1_000_000 + 61_000)).not.toBe(first);
});

test('tenants are cached apart', () => {
  const a = cachedEntityCoverageStats('tenant-a', 5_000_000);
  expect(cachedEntityCoverageStats('tenant-b', 5_000_000)).not.toBe(a);
});
