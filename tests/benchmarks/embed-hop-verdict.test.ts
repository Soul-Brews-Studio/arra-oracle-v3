import { describe, expect, test } from 'bun:test';
import { hopVerdict, summarize } from '../../benchmarks/embed-hop-metrics.ts';

describe('embed hop verdict (#3121 done-when 4: p95 within 10%)', () => {
  const inProcess = summarize(Array.from({ length: 20 }, (_, i) => 10 + i)); // 10..29 ms
  test('summary of 20 calls: nearest-rank p50 and p95, mean, min, max', () => {
    expect(inProcess).toEqual({ calls: 20, p50Ms: 19, p95Ms: 28, meanMs: 19.5, minMs: 10, maxMs: 29 });
  });
  test('a hop that adds 2.7 ms to a 28 ms p95 (9.6%) passes', () => {
    const v = hopVerdict(inProcess, summarize(Array.from({ length: 20 }, (_, i) => 10 + i + 2.7)));
    expect(v.p95AddedMs).toBeCloseTo(2.7, 9);
    expect(v.p95Pct).toBeCloseTo((2.7 / 28) * 100, 9);
    expect(v.p95Within10Pct).toBe(true);
  });
  test('a hop that adds 3 ms to a 28 ms p95 fails', () => {
    const v = hopVerdict(inProcess, summarize(Array.from({ length: 20 }, (_, i) => 13 + i)));
    expect(v.p50AddedMs).toBe(3);
    expect(v.p95Within10Pct).toBe(false);
  });
  test('no calls gives zeros, not NaN', () => {
    expect(summarize([])).toEqual({ calls: 0, p50Ms: 0, p95Ms: 0, meanMs: 0, minMs: 0, maxMs: 0 });
  });
});
