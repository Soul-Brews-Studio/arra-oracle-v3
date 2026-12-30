import { describe, expect, test } from 'bun:test';
import { shortTexts } from '../../benchmarks/embed-hop-metrics.ts';

describe('embed hop short texts', () => {
  test('200 distinct short texts, the same on every run', () => {
    const texts = shortTexts(200);
    expect(texts).toHaveLength(200);
    expect(new Set(texts).size).toBe(200);
    expect(texts).toEqual(shortTexts(200));
    expect(Math.max(...texts.map((t) => t.length))).toBeLessThan(40);
  });
});
