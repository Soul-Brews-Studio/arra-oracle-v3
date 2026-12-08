import { describe, expect, test } from 'bun:test';
import { percentile } from '../../benchmarks/embedder-metrics.ts';

describe('percentile (nearest rank)', () => {
  const values = Array.from({ length: 30 }, (_, i) => (30 - i) * 10); // unsorted: 300 down to 10
  test('p50 and p95 of 30 values', () => {
    expect(percentile(values, 50)).toBe(150);
    expect(percentile(values, 95)).toBe(290);
  });
  test('p0 is the minimum, p100 the maximum, and an empty list is 0', () => {
    expect(percentile(values, 0)).toBe(10);
    expect(percentile(values, 100)).toBe(300);
    expect(percentile([], 50)).toBe(0);
  });
  test('does not reorder the caller\'s array', () => {
    const copy = [3, 1, 2];
    percentile(copy, 50);
    expect(copy).toEqual([3, 1, 2]);
  });
});
