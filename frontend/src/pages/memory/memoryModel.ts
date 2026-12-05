// View-model helpers for the hand-written memory tier (/api/memory/recall). Pure, no React.

export type MemoryConfidence = {
  score: number;
  label?: string;
  freshness?: number;
  usageCount?: number;
  lastAccessedAgeDays?: number;
  components?: { match?: number; freshness?: number; provenance?: number; usage?: number };
  warnings?: string[];
  reasons?: string[];
};

export type RankedMemory = {
  id: string;
  content: string;
  title?: string;
  tags?: string[];
  source?: string;
  createdAt: string;
  updatedAt: string;
  validFrom?: string;
  validTo?: string;
  validUntil?: string;
  supersededAt?: string;
  supersededReason?: string;
  confidence: MemoryConfidence;
  ranking?: {
    score: number;
    components?: { match?: number; confidence?: number; heat?: number; validTime?: number };
    strategy?: string;
  };
};

export type MemoryRecallResponse = {
  query?: string;
  asOf?: string;
  total: number;
  items: RankedMemory[];
};

export type MemoryDashboardSummary = {
  total: number;
  sourceCoverage: number;
  avgConfidence: number;
  avgHeat: number;
  avgProvenance: number;
  validWindowCount: number;
  highConfidenceCount: number;
};

export function bounded(value: unknown): number {
  const numeric = Number(value ?? 0);
  return Number.isFinite(numeric) ? Math.max(0, Math.min(1, numeric)) : 0;
}

function average(items: RankedMemory[], signal: (memory: RankedMemory) => number): number {
  return items.length ? items.reduce((sum, item) => sum + signal(item), 0) / items.length : 0;
}

export function percentText(value: number): string {
  return `${Math.round(bounded(value) * 100)}%`;
}

export function memoryHeat(memory: RankedMemory): number {
  return bounded(memory.ranking?.components?.heat ?? memory.confidence?.components?.usage);
}

export function memoryRank(memory: RankedMemory): number {
  return bounded(memory.ranking?.score ?? memory.confidence?.score);
}

export function hasValidWindow(memory: RankedMemory): boolean {
  return Boolean(memory.validFrom || memory.validTo || memory.validUntil);
}

export function isBounded(memory: RankedMemory): boolean {
  return Boolean(memory.validTo || memory.validUntil);
}

export function validTimeScore(memory: RankedMemory): number {
  return bounded(memory.ranking?.components?.validTime ?? (hasValidWindow(memory) ? 1 : 0.75));
}

export function memoryDashboardSummary(items: RankedMemory[]): MemoryDashboardSummary {
  return {
    total: items.length,
    sourceCoverage: average(items, (item) => item.source ? 1 : 0),
    avgConfidence: average(items, (item) => bounded(item.confidence?.score)),
    avgHeat: average(items, memoryHeat),
    avgProvenance: average(items, (item) => bounded(item.confidence?.components?.provenance)),
    validWindowCount: items.filter(hasValidWindow).length,
    highConfidenceCount: items.filter((item) => item.confidence?.label === 'high' || (item.confidence?.score ?? 0) >= 0.75).length,
  };
}

export function memoryPreview(content: string, maxLength = 220): string {
  const compact = (content ?? '').replace(/\s+/g, ' ').trim() || 'No memory preview returned.';
  return compact.length > maxLength ? `${compact.slice(0, maxLength - 1).trimEnd()}…` : compact;
}

export function shortDate(value?: string): string {
  if (!value) return 'open';
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString().slice(0, 10) : value;
}

export function validTimeWindow(memory: RankedMemory): string {
  const start = memory.validFrom || memory.createdAt;
  const end = memory.validTo || memory.validUntil;
  return end ? `valid ${shortDate(start)} → ${shortDate(end)}` : `valid since ${shortDate(start)}`;
}

/** 'good' ≥ 75%, 'fair' ≥ 45%, else 'poor' — drives the rank pill colour. */
export function rankTone(score: number): 'good' | 'fair' | 'poor' {
  return score >= 0.75 ? 'good' : score >= 0.45 ? 'fair' : 'poor';
}
