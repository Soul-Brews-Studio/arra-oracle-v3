import { describe, expect, test } from 'bun:test';
import { splitPassageQuery } from '../../benchmarks/embedder-metrics.ts';

const text = (length: number) => Array.from({ length }, (_, i) => String.fromCharCode(97 + (i % 26))).join('');

describe('splitPassageQuery', () => {
  test('a long document gives passage = chars 0-1500 and query = chars 1500-1800', () => {
    const t = text(5000);
    const s = splitPassageQuery(t);
    expect(s.passage).toBe(t.slice(0, 1500));
    expect(s.query).toBe(t.slice(1500, 1800));
  });
  test('a shorter document keeps its last third (at most 300 characters) as the query', () => {
    const s = splitPassageQuery(text(900));
    expect(s.query.length).toBe(300);
    expect(s.queryEnd).toBe(900);
    expect(splitPassageQuery(text(200)).query.length).toBe(66);
  });
  test('the passage and the query never overlap, for every length from 200 to 4000', () => {
    for (let length = 200; length <= 4000; length += 1) {
      const s = splitPassageQuery(text(length));
      expect(s.passageEnd).toBeLessThanOrEqual(s.queryStart);
      expect(s.passage.length).toBeLessThanOrEqual(1500);
      expect(s.passage.length).toBeGreaterThan(0);
      expect(s.query.length).toBeGreaterThan(0);
      expect(s.query.length).toBeLessThanOrEqual(300);
    }
  });
});
