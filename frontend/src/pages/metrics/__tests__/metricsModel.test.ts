import { describe, expect, test } from 'bun:test';
import { countRows, formatBytes, formatDuration, memoryBars, parseMetrics, requestRate } from '../metricsModel';

const live = {
  uptime: 88.161, requestCount: 37, avgResponseMs: 24.054, lastResponseMs: 1, maxResponseMs: 809, activeConnections: 2,
  errorCount: 3, statusCounts: { '1xx': 0, '2xx': 33, '3xx': 0, '4xx': 1, '5xx': 3, unknown: 0 },
  methodCounts: { GET: 34, POST: 3 }, lastRestart: '2026-12-05T01:55:34.015Z',
  memoryUsage: { rss: 94717008, heapTotal: 24363008, heapUsed: 24818646, external: 8865665, arrayBuffers: 101658 },
};

describe('metrics model', () => {
  test('formats durations and bytes for dashboard cards', () => {
    expect(formatDuration(12.4)).toBe('12s');
    expect(formatDuration(125)).toBe('2m 5s');
    expect(formatDuration(7200)).toBe('2h');
    expect(formatDuration(3720)).toBe('1h 2m');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(16 * 1024 * 1024)).toBe('16 MB');
  });

  test('parses the live /api/v1/metrics shape', () => {
    const m = parseMetrics(live);
    expect(m.requestCount).toBe(37);
    expect(m.memoryUsage.rss).toBe(94717008);
    expect(m.errorCount).toBe(3);
    expect(m.methodCounts).toEqual({ GET: 34, POST: 3 });
  });

  test('rejects a body with no uptime, tolerates missing optional counts', () => {
    expect(() => parseMetrics({ success: false })).toThrow('no metrics snapshot');
    const m = parseMetrics({ uptime: 10, requestCount: 5 });
    expect(m.statusCounts).toBeUndefined();
    expect(m.memoryUsage.heapUsed).toBe(0);
  });

  test('request rate per minute, zero on zero uptime', () => {
    expect(requestRate({ requestCount: 60, uptime: 60 })).toBe(60);
    expect(requestRate({ requestCount: 5, uptime: 0 })).toBe(0);
  });

  test('memory bars scale to the largest figure', () => {
    const bars = memoryBars(live.memoryUsage);
    expect(bars.find((b) => b.label === 'RSS')?.percent).toBe(100);
    expect(bars).toHaveLength(5);
    expect(memoryBars({ rss: 0, heapTotal: 0, heapUsed: 0, external: 0, arrayBuffers: 0 }).every((b) => b.percent === 0)).toBe(true);
  });

  test('count rows drop zeros and sort by count', () => {
    const rows = countRows(live.statusCounts);
    expect(rows.map((r) => r.key)).toEqual(['2xx', '5xx', '4xx']);
    expect(Math.round(rows[0].percent)).toBe(89);
    expect(countRows(undefined)).toEqual([]);
  });
});
