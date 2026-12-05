// Heat / recency / valid-time / supersede signals read from loosely-typed memory search results.
// Pure, no React. Ported from the retired MemoryHealthPanel + MemoryDashboardInsights.

export type MemorySignal = { heatScore?: number; lastRecalled?: string; usageCount?: number; heatPending: boolean };
export type ValidWindow = { title: string; start?: string; end?: string; active: boolean };
export type SupersedeEdge = { from: string; to: string; at?: string; reason?: string };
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

/** Heat for a search result: explicit heat-score first, then a usage-count curve (log, saturating at 20). */
export function heatValue(result: unknown): number | undefined {
  const signal = memorySignalFor(result);
  if (signal.heatScore !== undefined) return signal.heatScore;
  const usage = signal.usageCount ?? 0;
  return usage > 0 ? Math.min(1, Math.log1p(usage) / Math.log1p(20)) : undefined;
}

export function confidenceValue(result: unknown): number {
  const source = record(result);
  const score = numberValue(record(source.confidence).score) ?? numberValue(source.rankingScore) ?? numberValue(source.score) ?? 0;
  return Math.max(0, Math.min(1, score));
}

export function titleOf(result: unknown): string {
  const source = record(result);
  for (const key of ['title', 'source_file', 'sourceFile', 'id']) {
    const value = source[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return 'Untitled memory';
}

function textValue(source: Record<string, unknown>, keys: string[]): string | undefined {
  const metadata = record(source.metadata);
  for (const key of keys) {
    const value = source[key] ?? metadata[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return new Date(value).toISOString();
  }
  return undefined;
}

function dateText(value?: string): string | undefined {
  if (!value) return undefined;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString().slice(0, 10) : value.slice(0, 24);
}

export function validWindow(result: unknown, now = Date.now()): ValidWindow {
  const source = record(result);
  const start = textValue(source, ['valid_from', 'validFrom', 'valid_time', 'validTime', 'createdAt', 'created_at']);
  const end = textValue(source, ['valid_until', 'validUntil', 'valid_to', 'validTo']);
  const startMs = start ? Date.parse(start) : Number.NEGATIVE_INFINITY;
  const endMs = end ? Date.parse(end) : Number.POSITIVE_INFINITY;
  const active = (!Number.isFinite(startMs) || startMs <= now) && (!Number.isFinite(endMs) || endMs > now);
  return { title: titleOf(source), start: dateText(start), end: dateText(end), active };
}

export function supersedeEdge(result: unknown): SupersedeEdge | undefined {
  const source = record(result);
  const to = textValue(source, ['superseded_by', 'supersededBy']);
  if (!to) return undefined;
  return {
    from: titleOf(source),
    to,
    at: dateText(textValue(source, ['superseded_at', 'supersededAt'])),
    reason: textValue(source, ['superseded_reason', 'supersededReason']),
  };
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

/** 'hot' ≥ 75%, 'warm' ≥ 40%, 'cold' below, 'pending' when no heat is known. */
export function heatBand(heat?: number): 'hot' | 'warm' | 'cold' | 'pending' {
  if (heat === undefined) return 'pending';
  return heat >= 0.75 ? 'hot' : heat >= 0.4 ? 'warm' : 'cold';
}

export function memoryHealthStatus(state: 'idle' | 'loading' | 'ready' | 'error', query: string, total: number): string {
  if (state === 'idle') return 'Search memory to inspect heat-score, recency, and recall signals.';
  if (state === 'loading') return `Building memory health view for “${query}”…`;
  if (state === 'error') return 'Memory health search failed.';
  return total ? `${total} memory result${total === 1 ? '' : 's'} feeding health signals for “${query}”.` : `No memory signals found for “${query}”.`;
}
