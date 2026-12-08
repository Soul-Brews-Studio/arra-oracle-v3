import { describe, expect, test } from 'bun:test';
import { rankOf, topK } from '../../benchmarks/embedder-metrics.ts';

describe('rankOf and topK', () => {
  test('the best score is rank 1, the worst is rank n', () => {
    expect(rankOf([0.9, 0.5, 0.1], 0)).toBe(1);
    expect(rankOf([0.9, 0.5, 0.1], 2)).toBe(3);
  });
  test('ties count against the target: identical scores cannot flatter a service', () => {
    expect(rankOf([0.5, 0.5, 0.5], 0)).toBe(3);
  });
  test('topK lists the k best indexes, best first, equal scores by index', () => {
    expect(topK([0.1, 0.9, 0.5, 0.9], 3)).toEqual([1, 3, 2]);
    expect(topK([0.1, 0.2], 10)).toEqual([1, 0]);
  });
});
