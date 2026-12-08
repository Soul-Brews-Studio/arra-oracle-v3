import { describe, expect, test } from 'bun:test';
import { recallAtK } from '../../benchmarks/embedder-metrics.ts';

describe('recallAtK', () => {
  const ranks = [1, 2, 10, 11, 50];
  test('counts the share of ranks within k', () => {
    expect(recallAtK(ranks, 1)).toBe(0.2);
    expect(recallAtK(ranks, 10)).toBe(0.6);
    expect(recallAtK(ranks, 100)).toBe(1);
  });
  test('rank k itself is a hit, rank k+1 is not', () => {
    expect(recallAtK([10], 10)).toBe(1);
    expect(recallAtK([11], 10)).toBe(0);
  });
  test('no queries gives 0, not NaN', () => {
    expect(recallAtK([], 10)).toBe(0);
  });
});
