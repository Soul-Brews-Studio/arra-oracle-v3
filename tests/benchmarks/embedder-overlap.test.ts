import { describe, expect, test } from 'bun:test';
import { overlapAtK } from '../../benchmarks/embedder-metrics.ts';
import { pairOverlaps } from '../../benchmarks/embedder-compare.ts';

describe('overlapAtK', () => {
  test('the same set is 1 whatever the order, nothing in common is 0', () => {
    expect(overlapAtK([1, 2, 3], [3, 2, 1], 3)).toBe(1);
    expect(overlapAtK([1, 2, 3], [4, 5, 6], 3)).toBe(0);
  });
  test('is the shared share of k, and only the first k of each list count', () => {
    expect(overlapAtK([1, 2, 3, 4], [1, 2, 9, 8], 4)).toBe(0.5);
    expect(overlapAtK([1, 2, 7, 8], [1, 2, 9, 8], 2)).toBe(1);
  });
});

describe('pairOverlaps', () => {
  const result = (name: string, top10: string[][]) => ({ name, url: '', reachable: true, quality: { queries: top10.length, passages: 4, recallAt1: 0, recallAt10: 0, mrr: 0, ranks: [], top10 } });
  test('averages the overlap of every pair of services over the queries, and skips a service that failed', () => {
    const ids = ['a', 'b', 'c', 'd'];
    const one = result('one', [['a', 'b'], ['c', 'd']]);
    const two = result('two', [['a', 'b'], ['a', 'b']]);
    const down = { name: 'down', url: '', reachable: false };
    expect(pairOverlaps([one, two, down], ids)).toEqual([{ a: 'one', b: 'two', averageTop10Overlap: (1 / 10 * 2 + 0) / 2 }]);
  });
});
