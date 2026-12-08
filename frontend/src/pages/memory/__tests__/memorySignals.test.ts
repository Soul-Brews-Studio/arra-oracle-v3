import { describe, expect, test } from 'bun:test';
import {
  healthSummary, heatBand, heatLabel, heatValue, lastRecalledLabel, memoryHealthStatus, memorySignalFor,
  supersedeEdge, validWindow,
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
    expect([heatBand(0.8), heatBand(0.5), heatBand(0.1), heatBand()]).toEqual(['hot', 'warm', 'cold', 'pending']);
  });

  test('heat falls back to a usage curve when no heat-score exists', () => {
    expect(heatValue({ ranking: { components: { heat: 0.32 } } })).toBe(0.32);
    expect(heatValue({ usage_count: 20 })).toBeCloseTo(1);
    expect(heatValue({ id: 'none' })).toBeUndefined();
  });

  test('summarizes health with a pending count', () => {
    const s = healthSummary([{ heat_score: 0.8, last_recalled: '2026-06-17T00:00:00.000Z' }, { id: 'pending-heat' }]);
    expect(s).toMatchObject({ averageHeat: 0.8, heatBacked: 1, hot: 1, cold: 0, recalled: 1, pending: 1, total: 2 });
    expect(lastRecalledLabel(s.latestRecall)).toBe('2026-06-17');
  });

  test('valid-time windows and supersede edges', () => {
    const now = Date.parse('2026-07-01T00:00:00.000Z');
    expect(validWindow({ title: 'Hot', valid_time: '2026-06-01T00:00:00.000Z', valid_until: '2026-12-01T00:00:00.000Z' }, now))
      .toEqual({ title: 'Hot', start: '2026-06-01', end: '2026-12-01', active: true });
    expect(validWindow({ title: 'Gone', valid_until: '2026-06-15T00:00:00.000Z' }, now).active).toBe(false);
    const old = { title: 'Old memory', superseded_by: 'new-memory', superseded_at: '2026-06-10T00:00:00.000Z', superseded_reason: 'newer pattern' };
    expect(supersedeEdge(old)).toEqual({ from: 'Old memory', to: 'new-memory', at: '2026-06-10', reason: 'newer pattern' });
    expect(supersedeEdge({ title: 'x' })).toBeUndefined();
  });

  test('status line per search state', () => {
    expect(memoryHealthStatus('ready', 'deploy', 1)).toBe('1 memory result feeding health signals for “deploy”.');
    expect(memoryHealthStatus('ready', 'deploy', 0)).toBe('No memory signals found for “deploy”.');
    expect(memoryHealthStatus('error', 'q', 0)).toBe('Memory health search failed.');
  });
});
