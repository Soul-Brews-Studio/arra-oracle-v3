import { describe, expect, test } from 'bun:test';
import { EMPTY_MEMORY_STATS, normalizeMemoryStats, share } from '../memoryStats';

const payload = {
  total: 4,
  active: 3,
  superseded: 1,
  heat_distribution: { cold: 1, warm: 1, hot: 2 },
  confidence_histogram: { low: 1, medium: 2, high: 1 },
  supersede_chain: { linked: 1, max_depth: 2 },
  valid_time_coverage: { count: 2, percent: 0.5 },
};

describe('memory stats normalization', () => {
  test('a complete payload passes through unchanged', () => {
    expect(normalizeMemoryStats(payload)).toEqual(payload);
  });

  test('normalizes sparse payloads to dashboard-safe buckets', () => {
    expect(normalizeMemoryStats({ total: '2', heat_distribution: { hot: '1' }, valid_time_coverage: { percent: 2 } })).toEqual({
      total: 2,
      active: 0,
      superseded: 0,
      heat_distribution: { cold: 0, warm: 0, hot: 1 },
      confidence_histogram: { low: 0, medium: 0, high: 0 },
      supersede_chain: { linked: 0, max_depth: 0 },
      valid_time_coverage: { count: 0, percent: 1 },
    });
  });

  test('garbage and negatives become zeros', () => {
    expect(normalizeMemoryStats(null)).toEqual(EMPTY_MEMORY_STATS);
    expect(normalizeMemoryStats({ total: -3, active: 'x' }).total).toBe(0);
  });

  test('share divides within a group and is 0 for an empty group', () => {
    expect(share(2, 2, 1, 1)).toBe(0.5);
    expect(share(0, 0, 0, 0)).toBe(0);
  });
});
