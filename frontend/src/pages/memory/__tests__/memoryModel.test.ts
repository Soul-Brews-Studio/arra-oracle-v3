import { describe, expect, test } from 'bun:test';
import {
  memoryDashboardSummary, memoryPreview, percentText, rankTone, shortDate, validTimeScore, validTimeWindow,
  type RankedMemory,
} from '../memoryModel';

const memories: RankedMemory[] = [{
  id: 'm1',
  content: 'Memory one',
  title: 'One',
  source: 'vault/one.md',
  tags: ['kb'],
  createdAt: '2026-06-01T00:00:00.000Z',
  updatedAt: '2026-06-02T00:00:00.000Z',
  validFrom: '2026-06-01T00:00:00.000Z',
  validTo: '2026-07-01T00:00:00.000Z',
  confidence: { score: 0.8, label: 'high', usageCount: 4, components: { provenance: 1, usage: 0.5 } },
  ranking: { score: 0.77, components: { heat: 0.6, validTime: 0.9 } },
}, {
  id: 'm2',
  content: 'Memory two',
  createdAt: '2026-06-03T00:00:00.000Z',
  updatedAt: '2026-06-04T00:00:00.000Z',
  confidence: { score: 0.4, label: 'low', components: { provenance: 0.2, usage: 0 } },
}];

describe('memory dashboard helpers', () => {
  test('summarizes provenance, heat, confidence, and valid-time signals', () => {
    const summary = memoryDashboardSummary(memories);
    expect(summary.total).toBe(2);
    expect(percentText(summary.sourceCoverage)).toBe('50%');
    expect(percentText(summary.avgConfidence)).toBe('60%');
    expect(percentText(summary.avgHeat)).toBe('30%');
    expect(percentText(summary.avgProvenance)).toBe('60%');
    expect(summary.validWindowCount).toBe(1);
    expect(summary.highConfidenceCount).toBe(1);
  });

  test('an empty tier summarizes to zeros, not NaN', () => {
    expect(memoryDashboardSummary([])).toEqual({
      total: 0, sourceCoverage: 0, avgConfidence: 0, avgHeat: 0, avgProvenance: 0, validWindowCount: 0, highConfidenceCount: 0,
    });
  });

  test('formats valid-time windows, bounded and open-ended', () => {
    expect(validTimeWindow(memories[0])).toBe('valid 2026-06-01 → 2026-07-01');
    expect(validTimeWindow(memories[1])).toBe('valid since 2026-06-03');
    expect(validTimeScore(memories[0])).toBe(0.9);
    expect(validTimeScore(memories[1])).toBe(0.75);
    expect(shortDate(undefined)).toBe('open');
    expect(shortDate('not a date')).toBe('not a date');
  });

  test('previews collapse whitespace and truncate with an ellipsis', () => {
    expect(memoryPreview('  a \n  b  ')).toBe('a b');
    expect(memoryPreview('')).toBe('No memory preview returned.');
    expect(memoryPreview('x'.repeat(300), 10)).toBe(`${'x'.repeat(9)}…`);
  });

  test('percentText clamps and rankTone buckets', () => {
    expect(percentText(1.7)).toBe('100%');
    expect(percentText(Number.NaN)).toBe('0%');
    expect([rankTone(0.8), rankTone(0.5), rankTone(0.1)]).toEqual(['good', 'fair', 'poor']);
  });
});
