/**
 * `vector` of `GET /api/v1/stats`: the primary's numbers (`enabled`, `count`, `collection`, what clients read) plus
 * `collections`, one entry per collection in vector-server.json (#3177). One number hid a 524,191-job queue behind
 * `vector.count: 703` for months: each collection now says its own rows, dimensions and pending jobs.
 *
 * Cheap by construction: `rows` is the adapter's own count (no scan), `pending_jobs` one grouped read of the
 * partial index over pending+claimed jobs. A collection whose store fails to open reports `rows: null` and an
 * `error`; it never fails the response.
 */
import { sqlite } from '@/db/index.ts';
import { queueDepth } from '@/indexer/jobs-queue.ts';
import { withYieldingTimeout } from '@/util/yielding-timeout.ts';
import { localNativeVectorDisabledReason, localVectorIndexMissingReason } from '@/vector/cpu-capabilities.ts';
import { ensureVectorStoreConnected, getEmbeddingModels, getVectorStoreConfigByModel } from '@/vector/factory.ts';
import { spaceVectorCount } from '@/vector/space-count.ts';
import { KNOWN_DIMS } from '@/vector/known-dims.ts';
import { loadActiveVectorConfig, primaryModelKey } from '@/vector/primary-model.ts';
import type { VectorCollectionConfig } from '@/vector/config-types.ts';

export interface CollectionStat {
  key: string;
  model: string;
  dims: number | null;
  /** The collection's rows; null when it was not asked (disabled) or its store would not open. */
  rows: number | null;
  primary: boolean;
  enabled: boolean;
  /** Indexing jobs waiting or claimed for this collection. */
  pending_jobs: number;
  error?: string;
}

export interface VectorStatsDeps {
  /** Every collection of the config, disabled ones too. */
  collections: () => Record<string, Pick<VectorCollectionConfig, 'model' | 'enabled' | 'embedder'>>;
  primary: () => string;
  /** The row count of one enabled collection; throws when its store is unreachable. */
  rows: (key: string, timeoutMs: number) => Promise<number>;
  pending: () => Record<string, number>;
}

function configuredCollections(): ReturnType<VectorStatsDeps['collections']> {
  const raw = loadActiveVectorConfig()?.collections ?? {};
  if (Object.keys(raw).length > 0) return raw;
  return Object.fromEntries(Object.entries(getEmbeddingModels()).map(([key, preset]) => [key, { model: preset.model, embedder: preset.embedder }]));
}

export const defaultVectorStatsDeps: VectorStatsDeps = {
  collections: configuredCollections,
  primary: () => primaryModelKey(getEmbeddingModels()),
  async rows(key, timeoutMs) {
    const cfg = getVectorStoreConfigByModel(key);
    const unavailable = localNativeVectorDisabledReason(cfg.type) || localVectorIndexMissingReason(cfg);
    if (unavailable) throw new Error(unavailable);
    const store = await ensureVectorStoreConnected(key);
    return spaceVectorCount((await withYieldingTimeout(store.getStats(), timeoutMs)).count);
  },
  pending() {
    try { return queueDepth(sqlite); } catch { return {}; } // a database without the job table has no queue
  },
};

function dimsOf(col: Pick<VectorCollectionConfig, 'model' | 'embedder'>): number | null {
  return col.embedder?.dimensions ?? KNOWN_DIMS[col.embedder?.model ?? ''] ?? KNOWN_DIMS[col.model] ?? null;
}

export async function collectionStats(timeoutMs: number, deps: VectorStatsDeps = defaultVectorStatsDeps): Promise<CollectionStat[]> {
  const cols = deps.collections();
  const primary = deps.primary();
  const pending = deps.pending();
  return Promise.all(Object.entries(cols).map(async ([key, col]): Promise<CollectionStat> => {
    const enabled = col.enabled !== false;
    const base = { key, model: col.model, dims: dimsOf(col), primary: key === primary, enabled, pending_jobs: pending[key] ?? 0 };
    if (!enabled) return { ...base, rows: null };
    try {
      return { ...base, rows: await deps.rows(key, timeoutMs) };
    } catch (error) {
      return { ...base, rows: null, error: error instanceof Error ? error.message : String(error) };
    }
  }));
}
