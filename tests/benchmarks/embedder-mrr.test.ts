import { describe, expect, test } from 'bun:test';
import { meanReciprocalRank } from '../../benchmarks/embedder-metrics.ts';

describe('meanReciprocalRank', () => {
  test('is the mean of 1 / rank', () => {
    expect(meanReciprocalRank([1, 2, 4])).toBeCloseTo((1 + 0.5 + 0.25) / 3, 10);
  });
  test('all first is 1, and a miss deep in the list barely counts', () => {
    expect(meanReciprocalRank([1, 1, 1])).toBe(1);
    expect(meanReciprocalRank([1000])).toBeCloseTo(0.001, 10);
  });
  test('no queries gives 0, not NaN', () => {
    expect(meanReciprocalRank([])).toBe(0);
  });
});
