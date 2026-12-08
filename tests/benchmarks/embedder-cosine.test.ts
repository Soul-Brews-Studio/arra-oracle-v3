import { describe, expect, test } from 'bun:test';
import { cosine } from '../../benchmarks/embedder-metrics.ts';

describe('cosine', () => {
  test('identical direction is 1, whatever the length', () => {
    expect(cosine([1, 2, 3], [2, 4, 6])).toBeCloseTo(1, 10);
  });
  test('orthogonal is 0 and opposite is -1', () => {
    expect(cosine([1, 0], [0, 5])).toBe(0);
    expect(cosine([1, 1], [-1, -1])).toBeCloseTo(-1, 10);
  });
  test('a zero vector scores 0 instead of NaN', () => {
    expect(cosine([0, 0], [1, 1])).toBe(0);
  });
  test('works on Float32Array and refuses vectors of different length', () => {
    expect(cosine(Float32Array.from([3, 4]), Float32Array.from([3, 4]))).toBeCloseTo(1, 6);
    expect(() => cosine([1, 2], [1, 2, 3])).toThrow(/differ in length/);
  });
});
