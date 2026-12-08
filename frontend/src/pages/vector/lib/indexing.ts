// View-model for the Index tab: job status, gap, notices, cost lines.
import type { CostWindow, VectorIndexModelEntry, VectorIndexStatusResponse } from './types';

type Models = Record<string, VectorIndexModelEntry>;

export function formatIndexEta(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return 'calculating';
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest ? `${minutes}m ${rest}s` : `${minutes}m`;
}

export function progressFor(status: VectorIndexStatusResponse): number {
  if (status.total <= 0) return status.status === 'completed' ? 100 : 0;
  return Math.min(100, Math.round((status.current / status.total) * 100));
}

export function isIndexing(status: VectorIndexStatusResponse | null): boolean {
  return status?.status === 'indexing' || status?.status === 'stopping';
}

export function totalVectors(models: Models): number {
  return Object.values(models).reduce((sum, m) => sum + (m.count ?? 0), 0);
}

export function gapLabel(models: Models, status: VectorIndexStatusResponse | null): string {
  if (status?.total && status.total > status.current) return `${(status.total - status.current).toLocaleString()} docs need backfill`;
  if (!totalVectors(models)) return 'Source docs need a first vector backfill.';
  return '0 docs need backfill';
}

export function statusSummary(status: VectorIndexStatusResponse | null): string {
  if (!status || status.status === 'idle') return 'No active index job.';
  if (status.status === 'completed') return `Completed ${status.model} reindex.`;
  if (status.status === 'error') return `Failed ${status.model} reindex.`;
  if (status.status === 'stopped') return `Stopped ${status.model} reindex.`;
  if (status.status === 'stopping') return `Stopping ${status.model} reindex…`;
  return `Backfilling ${status.model}… ${status.current.toLocaleString()}/${status.total.toLocaleString()} (${progressFor(status)}%)`;
}

export type JobNotice = { title: string; detail: string; tone: 'ok' | 'warn' | 'err' };

export function jobNotice(status: VectorIndexStatusResponse | null): JobNotice | null {
  if (!status || status.status === 'idle' || isIndexing(status)) return null;
  const done = `${status.current.toLocaleString()}/${status.total.toLocaleString()}`;
  if (status.status === 'completed') {
    return { title: 'Index job complete', detail: `${status.model} indexed ${done} docs.`, tone: 'ok' };
  }
  if (status.status === 'stopped') {
    return { title: 'Index job stopped', detail: status.error ?? `${status.model} stopped at ${done} docs.`, tone: 'warn' };
  }
  return { title: 'Index job failed', detail: status.error ?? `${status.model} failed before completing the vector backfill.`, tone: 'err' };
}

export function syncState(model: VectorIndexModelEntry): string {
  return (model.count ?? 0) > 0 ? 'synced' : 'not indexed';
}

export function formatCost(value?: number): string {
  if (typeof value !== 'number') return 'unknown';
  return value === 0 ? 'Free / local' : `$${value.toFixed(4)}`;
}

export function topProviderCosts(window?: CostWindow, limit = 3) {
  return Object.entries(window?.providers ?? {})
    .map(([key, row]) => ({ ...row, provider: row.provider ?? key }))
    .sort((a, b) => b.inputTokens - a.inputTokens)
    .slice(0, limit);
}

export function dailyCostLine(window?: CostWindow): string {
  const w = window ?? { inputTokens: 0, apiCalls: 0, estimatedUsd: 0 };
  return `${w.inputTokens.toLocaleString()} tokens · ${w.apiCalls.toLocaleString()} API calls · ${formatCost(w.estimatedUsd)} today`;
}
