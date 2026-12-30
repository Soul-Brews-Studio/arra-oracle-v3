// Heat / recency signals read from loosely-typed memory search results.
// Pure, no React. Ported from the retired MemoryHealthPanel + MemoryDashboardInsights.

export type MemorySignal = { heatScore?: number; lastRecalled?: string; usageCount?: number; heatPending: boolean };
export type HealthSummary = {
  averageHeat?: number; heatBacked: number; hot: number; cold: number;
  latestRecall?: string; recalled: number; pending: number; total: number;
};

const heatKeys = ['heat_score', 'heatScore', 'heat-score', 'memory_heat_score', 'memoryHeatScore'];
const recalledKeys = ['last_recalled', 'lastRecalled', 'last_recalled_at', 'lastRecalledAt', 'last_accessed_at', 'lastAccessedAt'];
const usageKeys = ['usage_count', 'usageCount', 'recall_count', 'recallCount', 'visit_count', 'visitCount'];
const heatPaths = [['ranking', 'components', 'heat'], ['confidence', 'components', 'usage']];
const usagePaths = [['confidence', 'usageCount']];

export function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function firstValue(source: Record<string, unknown>, keys: string[]): unknown {
  const metadata = record(source.metadata);
  for (const key of keys) {
    if (source[key] !== undefined) return source[key];
    if (metadata[key] !== undefined) return metadata[key];
  }
  return undefined;
}

function firstPath(source: Record<string, unknown>, paths: string[][]): unknown {
  for (const path of paths) {
    let value: unknown = source;
    for (const part of path) value = record(value)[part];
    if (value !== undefined) return value;
  }
  return undefined;
}

function numberValue(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function normalizeHeat(value: unknown): number | undefined {
  const parsed = numberValue(value);
  if (parsed === undefined) return undefined;
  return Math.max(0, Math.min(1, parsed > 1 ? parsed / 100 : parsed));
}

function dateValue(value: unknown): string | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? new Date(value).toISOString() : undefined;
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : undefined;
}

export function memorySignalFor(result: unknown): MemorySignal {
  const source = record(result);
  const heatScore = normalizeHeat(firstValue(source, heatKeys) ?? firstPath(source, heatPaths));
  const lastRecalled = dateValue(firstValue(source, recalledKeys));
  const usageCount = numberValue(firstValue(source, usageKeys) ?? firstPath(source, usagePaths));
  return { heatScore, lastRecalled, usageCount, heatPending: heatScore === undefined };
}

export function heatLabel(heat?: number): string {
  return heat === undefined ? 'pending' : `${Math.round(heat * 100)}%`;
}

export function lastRecalledLabel(value?: string): string {
  return value ? value.slice(0, 10) : 'not recalled yet';
}

export function healthSummary(results: unknown[]): HealthSummary {
  const signals = results.map(memorySignalFor);
  const heats = signals.map((s) => s.heatScore).filter((v): v is number => v !== undefined);
  const recalled = signals.map((s) => s.lastRecalled).filter((v): v is string => Boolean(v));
  return {
    averageHeat: heats.length ? heats.reduce((sum, v) => sum + v, 0) / heats.length : undefined,
    heatBacked: heats.length,
    hot: heats.filter((v) => v >= 0.75).length,
    cold: heats.filter((v) => v < 0.4).length,
    latestRecall: [...recalled].sort().at(-1),
    recalled: recalled.length,
    pending: results.length - heats.length,
    total: results.length,
  };
}
