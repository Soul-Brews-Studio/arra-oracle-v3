// View-model for the Vector search tab and the document browser.
import type { LoadState, VectorIndexModelsResponse, VectorSearchResult } from './types';

export type VectorCollectionOption = {
  key: string;
  collection: string;
  model: string;
  adapter: string;
  count?: number;
};

export const FALLBACK_COLLECTIONS: VectorCollectionOption[] = [
  { key: 'bge-m3', collection: 'oracle_knowledge_bge_m3', model: 'bge-m3', adapter: 'sqlite-vec' },
  { key: 'nomic', collection: 'oracle_knowledge', model: 'nomic-embed-text', adapter: 'sqlite-vec' },
  { key: 'qwen3', collection: 'oracle_knowledge_qwen3', model: 'qwen3-embedding', adapter: 'sqlite-vec' },
];

/** Collection selector rows; empty registry falls back to the three stock collections. */
export function collectionsFromModels(response?: VectorIndexModelsResponse | null, fallback = true): VectorCollectionOption[] {
  const entries = Object.entries(response?.models ?? {});
  if (!entries.length) return fallback ? FALLBACK_COLLECTIONS : [];
  return entries
    .map(([key, value]) => ({
      key,
      collection: value.collection || key,
      model: value.model || key,
      adapter: value.adapter || 'unknown',
      count: value.count,
    }))
    .sort((a, b) => a.collection.localeCompare(b.collection));
}

export function collectionLabel(item: VectorCollectionOption): string {
  const count = typeof item.count === 'number' ? ` · ${item.count.toLocaleString()} docs` : '';
  return `${item.key} · ${item.collection}${count}`;
}

export function contentPreview(content: string, maxLength = 180): string {
  const compact = (content ?? '').replace(/\s+/g, ' ').trim();
  if (compact.length <= maxLength) return compact;
  return `${compact.slice(0, maxLength - 1).trimEnd()}…`;
}

/** Cosine distance in [0, 2] → similarity in [0, 1]. */
export function cosineDistanceToSimilarity(distance: number): number {
  return Math.max(0, Math.min(1, 1 - distance / 2));
}

type Scored = Pick<VectorSearchResult, 'distance' | 'score'>;

export function distanceLabel(result: Scored): string {
  if (typeof result.distance === 'number' && Number.isFinite(result.distance)) return result.distance.toFixed(3);
  if (typeof result.score === 'number' && Number.isFinite(result.score)) return `${(result.score * 100).toFixed(1)}%`;
  return '—';
}

export function distancePercent(result: Scored): number {
  if (typeof result.score === 'number' && Number.isFinite(result.score)) return Math.max(0, Math.min(100, result.score * 100));
  if (typeof result.distance === 'number' && Number.isFinite(result.distance)) return cosineDistanceToSimilarity(result.distance) * 100;
  return 0;
}

export function resultTitle(result: VectorSearchResult): string {
  return result.title || result.source_file || result.id;
}

export function resultConcepts(result: VectorSearchResult): string[] {
  return Array.isArray(result.concepts) ? result.concepts.filter((c) => typeof c === 'string') : [];
}

export function searchStatus(state: LoadState, query: string, shown: number, total: number): string {
  if (state === 'idle') return 'Enter a query and choose a collection to preview vector matches.';
  if (state === 'loading') return `Searching “${query}”…`;
  if (state === 'error') return 'Vector search failed.';
  if (!shown) return `No vector matches found for “${query}”.`;
  return `${shown} shown${total > shown ? ` of ${total}` : ''} for “${query}”.`;
}

/** Defensive read of a search payload: malformed fields become empty, never throw. */
export function normalizeSearchResponse(payload: unknown): { results: VectorSearchResult[]; total: number } {
  const row = (payload && typeof payload === 'object') ? payload as Record<string, unknown> : {};
  const results = Array.isArray(row.results) ? row.results as VectorSearchResult[] : [];
  const total = typeof row.total === 'number' && Number.isFinite(row.total) ? row.total : results.length;
  return { results, total };
}
