/**
 * What `memoryConfidence` reads of a record: a memory of the memory store (`MemoryRecord` is a structural superset) or a
 * document hit that `GET /api/vector/search` and the sleep workers dress as one. This file is core's, not the memory
 * cluster's: vector search and the health report use it, and a plugin (memory-tiers) keeps its own copy for its routes.
 */
export type ConfidenceInput = {
  source?: string;
  tags?: string[];
  title?: string;
  createdAt: string;
  updatedAt: string;
  usageCount?: number;
  lastAccessedAt?: string;
};

export type MemoryConfidence = {
  score: number;
  label: 'high' | 'medium' | 'low';
  ageDays: number;
  freshness: number;
  usageCount: number;
  lastAccessedAgeDays?: number;
  components: {
    match: number;
    freshness: number;
    provenance: number;
    usage: number;
  };
  warnings: string[];
  reasons: string[];
};

type ConfidenceMode = 'keyword' | 'semantic';

type MemoryConfidenceOptions = {
  mode?: ConfidenceMode;
  now?: Date;
  semanticScore?: number;
  usageWeight?: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const ANCHORED_HALF_LIFE_DAYS = 139;
const UNVALIDATED_HALF_LIFE_DAYS = 30;
const USAGE_WEIGHT_ENV = 'ORACLE_MEMORY_USAGE_CONFIDENCE_WEIGHT';
export const DEFAULT_MEMORY_USAGE_CONFIDENCE_WEIGHT = 0.1;

type Env = Record<string, string | undefined>;

export type MemoryUsageConfidenceConfig = {
  usageWeight: number;
  defaultUsageWeight: number;
  source: 'default' | 'env';
  envKey?: typeof USAGE_WEIGHT_ENV;
  acceptedRange: { min: 0; max: 0.1 };
};

export function memoryConfidence(
  memory: ConfidenceInput,
  options: MemoryConfidenceOptions = {},
): MemoryConfidence {
  const now = options.now ?? new Date();
  const ageDays = daysSince(memory.updatedAt || memory.createdAt, now);
  const hasSource = Boolean(memory.source);
  const hasTags = Boolean(memory.tags?.length);
  const hasTitle = Boolean(memory.title);
  const halfLife = hasSource || hasTags ? ANCHORED_HALF_LIFE_DAYS : UNVALIDATED_HALF_LIFE_DAYS;
  const freshness = clamp(0.5 ** (ageDays / halfLife));
  const match = clamp(options.semanticScore ?? (options.mode === 'semantic' ? 0.6 : 0.65));
  const provenance = Math.min(1, (hasSource ? 0.45 : 0) + (hasTags ? 0.35 : 0) + (hasTitle ? 0.2 : 0));
  const usageCount = safeUsageCount(memory.usageCount);
  const lastAccessedAgeDays = memory.lastAccessedAt ? optionalDaysSince(memory.lastAccessedAt, now) : undefined;
  const usage = usageSignal(usageCount, lastAccessedAgeDays);
  const usageWeight = options.usageWeight === undefined
    ? memoryUsageConfidenceWeight()
    : clampMemoryUsageConfidenceWeight(options.usageWeight);
  const score = round(clamp((match * 0.5) + (freshness * 0.3) + (provenance * 0.2) + (usage * usageWeight)));

  return {
    score,
    label: score >= 0.75 ? 'high' : score >= 0.45 ? 'medium' : 'low',
    ageDays: round(ageDays),
    freshness: round(freshness),
    usageCount,
    lastAccessedAgeDays: lastAccessedAgeDays === undefined ? undefined : round(lastAccessedAgeDays),
    components: {
      match: round(match),
      freshness: round(freshness),
      provenance: round(provenance),
      usage: round(usage),
    },
    warnings: warnings(ageDays, match, hasSource, hasTags),
    reasons: reasons(options.mode ?? 'keyword', hasSource, hasTags, halfLife, usageCount),
  };
}

export const MEMORY_CONFIDENCE_STRATEGY = {
  stored: false,
  strategy: 'query-time-confidence',
  signals: ['match_score', 'freshness_decay', 'source', 'tags', 'title', 'usage_count', 'last_accessed_at'],
};

export function memoryUsageConfidenceConfig(env: Env = process.env): MemoryUsageConfidenceConfig {
  const configured = filled(env[USAGE_WEIGHT_ENV]);
  return {
    usageWeight: clampMemoryUsageConfidenceWeight(configured ? env[USAGE_WEIGHT_ENV] : undefined),
    defaultUsageWeight: DEFAULT_MEMORY_USAGE_CONFIDENCE_WEIGHT,
    source: configured ? 'env' : 'default',
    envKey: configured ? USAGE_WEIGHT_ENV : undefined,
    acceptedRange: { min: 0, max: 0.1 },
  };
}

export function memoryUsageConfidenceWeight(env: Env = process.env): number {
  return memoryUsageConfidenceConfig(env).usageWeight;
}

export function clampMemoryUsageConfidenceWeight(raw: string | number | undefined): number {
  const parsed = Number.parseFloat(String(raw ?? DEFAULT_MEMORY_USAGE_CONFIDENCE_WEIGHT));
  if (!Number.isFinite(parsed)) return DEFAULT_MEMORY_USAGE_CONFIDENCE_WEIGHT;
  return Math.max(0, Math.min(0.1, parsed));
}

function daysSince(value: string, now: Date): number {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return 0;
  return Math.max(0, (now.getTime() - timestamp) / DAY_MS);
}

function optionalDaysSince(value: string, now: Date): number | undefined {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? Math.max(0, (now.getTime() - timestamp) / DAY_MS) : undefined;
}

function filled(value?: string): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function safeUsageCount(value: unknown): number {
  const parsed = Number(value ?? 0);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return Math.floor(parsed);
}

function reasons(
  mode: ConfidenceMode,
  hasSource: boolean,
  hasTags: boolean,
  halfLifeDays: number,
  usageCount: number,
): string[] {
  const list = [
    'computed_at_query_time',
    `${mode}_match`,
    hasSource ? 'source_present' : 'source_missing',
    hasTags ? 'tags_present' : 'tags_missing',
    `freshness_half_life_${halfLifeDays}d`,
  ];
  if (usageCount > 0) list.push('retrieval_reinforced');
  return list;
}

function usageSignal(usageCount: number, lastAccessedAgeDays: number | undefined): number {
  if (!usageCount && lastAccessedAgeDays === undefined) return 0;
  const visitScore = usageCount ? clamp(Math.log1p(usageCount) / Math.log1p(20)) : 0;
  const recencyScore = lastAccessedAgeDays === undefined ? 0 : clamp(0.5 ** (lastAccessedAgeDays / 30));
  return clamp((visitScore * 0.7) + (recencyScore * 0.3));
}

function warnings(ageDays: number, match: number, hasSource: boolean, hasTags: boolean): string[] {
  const list: string[] = [];
  if (!hasSource) list.push('missing_source');
  if (!hasTags) list.push('missing_tags');
  if (!hasSource && !hasTags) list.push('unanchored_memory');
  if (!hasSource && !hasTags && ageDays >= UNVALIDATED_HALF_LIFE_DAYS) list.push('stale_unvalidated');
  if (match < 0.45) list.push('low_match_score');
  return list;
}

function clamp(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}
