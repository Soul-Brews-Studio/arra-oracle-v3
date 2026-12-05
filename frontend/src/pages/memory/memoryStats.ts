// /api/v1/memory/stats → dashboard-safe buckets. Sparse or string-typed payloads never break the view.

export interface MemoryStatsBuckets { cold: number; warm: number; hot: number }
export interface MemoryConfidenceHistogram { low: number; medium: number; high: number }

export interface MemoryStatsResponse {
  total: number;
  active: number;
  superseded: number;
  heat_distribution: MemoryStatsBuckets;
  confidence_histogram: MemoryConfidenceHistogram;
  supersede_chain: { linked: number; max_depth: number };
  valid_time_coverage: { count: number; percent: number };
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function count(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
}

export function normalizeMemoryStats(payload: unknown): MemoryStatsResponse {
  const data = record(payload);
  const heat = record(data.heat_distribution);
  const conf = record(data.confidence_histogram);
  const chain = record(data.supersede_chain);
  const coverage = record(data.valid_time_coverage);
  return {
    total: count(data.total),
    active: count(data.active),
    superseded: count(data.superseded),
    heat_distribution: { cold: count(heat.cold), warm: count(heat.warm), hot: count(heat.hot) },
    confidence_histogram: { low: count(conf.low), medium: count(conf.medium), high: count(conf.high) },
    supersede_chain: { linked: count(chain.linked), max_depth: count(chain.max_depth) },
    valid_time_coverage: { count: count(coverage.count), percent: Math.min(1, count(coverage.percent)) },
  };
}

export const EMPTY_MEMORY_STATS: MemoryStatsResponse = normalizeMemoryStats({});

/** Share of a bucket within its group, 0..1 (0 when the group is empty). */
export function share(part: number, ...all: number[]): number {
  const sum = all.reduce((acc, n) => acc + n, 0);
  return sum > 0 ? part / sum : 0;
}
