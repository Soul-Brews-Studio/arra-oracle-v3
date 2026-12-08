import { isRecord } from '../status/envelope';

/** GET /api/v1/metrics (not enveloped). Counts beyond the core five are newer and optional. */
export interface MemoryUsage { rss: number; heapTotal: number; heapUsed: number; external: number; arrayBuffers: number }
export interface MetricsSnapshot {
  uptime: number;
  requestCount: number;
  avgResponseMs: number;
  activeConnections: number;
  lastRestart: string;
  memoryUsage: MemoryUsage;
  lastResponseMs?: number;
  maxResponseMs?: number;
  errorCount?: number;
  statusCounts?: Record<string, number>;
  methodCounts?: Record<string, number>;
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function optNum(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function counts(value: unknown): Record<string, number> | undefined {
  if (!isRecord(value)) return undefined;
  return Object.fromEntries(Object.entries(value).filter(([, v]) => typeof v === 'number')) as Record<string, number>;
}

export function parseMetrics(body: unknown): MetricsSnapshot {
  if (!isRecord(body) || typeof body.uptime !== 'number') throw new Error('/api/v1/metrics returned no metrics snapshot');
  const mem = isRecord(body.memoryUsage) ? body.memoryUsage : {};
  return {
    uptime: num(body.uptime),
    requestCount: num(body.requestCount),
    avgResponseMs: num(body.avgResponseMs),
    activeConnections: num(body.activeConnections),
    lastRestart: typeof body.lastRestart === 'string' ? body.lastRestart : '',
    memoryUsage: { rss: num(mem.rss), heapTotal: num(mem.heapTotal), heapUsed: num(mem.heapUsed), external: num(mem.external), arrayBuffers: num(mem.arrayBuffers) },
    lastResponseMs: optNum(body.lastResponseMs),
    maxResponseMs: optNum(body.maxResponseMs),
    errorCount: optNum(body.errorCount),
    statusCounts: counts(body.statusCounts),
    methodCounts: counts(body.methodCounts),
  };
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const minutes = Math.floor(seconds / 60);
  const remaining = Math.round(seconds % 60);
  if (minutes < 60) return remaining ? `${minutes}m ${remaining}s` : `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const minuteRemainder = minutes % 60;
  return minuteRemainder ? `${hours}h ${minuteRemainder}m` : `${hours}h`;
}

export function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB'] as const;
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const precision = unitIndex === 0 || value >= 10 ? 0 : 1;
  return `${value.toFixed(precision)} ${units[unitIndex]}`;
}

export function restartLabel(iso: string): string {
  const timestamp = Date.parse(iso);
  if (!Number.isFinite(timestamp)) return iso || 'unknown';
  return new Date(timestamp).toLocaleString();
}

/** Requests per minute since the last restart. */
export function requestRate(metrics: Pick<MetricsSnapshot, 'requestCount' | 'uptime'>): number {
  return metrics.uptime > 0 ? (metrics.requestCount / metrics.uptime) * 60 : 0;
}

export interface MemoryBar { label: string; bytes: number; percent: number }

/** Memory figures as bars scaled to the largest one. */
export function memoryBars(memory: MemoryUsage): MemoryBar[] {
  const points: Array<[string, number]> = [
    ['Heap used', memory.heapUsed],
    ['Heap total', memory.heapTotal],
    ['RSS', memory.rss],
    ['External', memory.external],
    ['Array buffers', memory.arrayBuffers],
  ];
  const max = Math.max(...points.map(([, v]) => v));
  return points.map(([label, bytes]) => ({ label, bytes, percent: max > 0 ? (bytes / max) * 100 : 0 }));
}

/** A count map as sorted rows with each row's share of the total, zero rows dropped. */
export function countRows(map: Record<string, number> | undefined): Array<{ key: string; count: number; percent: number }> {
  const entries = Object.entries(map ?? {}).filter(([, v]) => v > 0);
  const total = entries.reduce((sum, [, v]) => sum + v, 0);
  return entries
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([key, count]) => ({ key, count, percent: total > 0 ? (count / total) * 100 : 0 }));
}
