/** /api/health reads entity coverage through a one-minute cache that never recounts inside a request once known. */
import { expect, test } from 'bun:test';
import { cachedEntityCoverageStats } from '../entity-coverage.ts';

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

test('inside the minute the same object; after it, the stale one now and a fresh one after the response', async () => {
  const first = cachedEntityCoverageStats('cache-test', 1_000_000);
  expect(cachedEntityCoverageStats('cache-test', 1_000_000 + 59_000)).toBe(first);
  expect(cachedEntityCoverageStats('cache-test', 1_000_000 + 61_000)).toBe(first); // no recount in the request
  await tick();
  expect(cachedEntityCoverageStats('cache-test', 1_000_000 + 62_000)).not.toBe(first);
});

test('a stale entry is recounted once, not once per request', async () => {
  const first = cachedEntityCoverageStats('once-test', 2_000_000);
  for (let i = 0; i < 5; i++) expect(cachedEntityCoverageStats('once-test', 2_000_000 + 61_000 + i)).toBe(first);
  await tick();
  const second = cachedEntityCoverageStats('once-test', 2_000_000 + 70_000);
  expect(second).not.toBe(first);
  await tick();
  expect(cachedEntityCoverageStats('once-test', 2_000_000 + 70_001)).toBe(second);
});

test('tenants are cached apart', () => {
  const a = cachedEntityCoverageStats('tenant-a', 5_000_000);
  expect(cachedEntityCoverageStats('tenant-b', 5_000_000)).not.toBe(a);
});
