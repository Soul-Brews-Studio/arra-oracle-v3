import { describe, expect, test } from 'bun:test';
import {
  healthSummary, heatLabel, lastRecalledLabel, memorySignalFor,
} from '../memorySignals';

describe('memory heat and recency signals', () => {
  test('normalizes backend and metadata heat-score variants', () => {
    expect(memorySignalFor({ heat_score: 0.82, last_recalled: '2026-06-17T01:02:03.000Z', usage_count: 7 })).toEqual({
      heatScore: 0.82, lastRecalled: '2026-06-17T01:02:03.000Z', usageCount: 7, heatPending: false,
    });
    expect(memorySignalFor({ metadata: { heatScore: 72, lastAccessedAt: 1781659001234 } }).heatScore).toBe(0.72);
    expect(memorySignalFor({ ranking: { components: { heat: 0.64 } }, confidence: { usageCount: 5 } }).heatScore).toBe(0.64);
    expect(memorySignalFor({ id: 'x' }).heatPending).toBe(true);
  });

  test('labels', () => {
    expect(heatLabel(0.44)).toBe('44%');
    expect(heatLabel(undefined)).toBe('pending');
    expect(lastRecalledLabel('2026-06-10T00:00:00.000Z')).toBe('2026-06-10');
    expect(lastRecalledLabel()).toBe('not recalled yet');
  });

  test('summarizes health with a pending count', () => {
    const s = healthSummary([{ heat_score: 0.8, last_recalled: '2026-06-17T00:00:00.000Z' }, { id: 'pending-heat' }]);
    expect(s).toMatchObject({ averageHeat: 0.8, heatBacked: 1, hot: 1, cold: 0, recalled: 1, pending: 1, total: 2 });
    expect(lastRecalledLabel(s.latestRecall)).toBe('2026-06-17');
  });
});
