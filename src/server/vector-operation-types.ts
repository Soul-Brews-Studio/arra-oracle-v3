import type { getVectorStoreConfigByModel } from '../vector/factory.ts';
import type { EmbedderName } from '../vector/embedder-moved.ts';
import type {
  VectorDBType,
  VectorDocument,
  VectorStoreAdapter,
} from '../vector/types.ts';
import type { ModelOutcome } from '../vector/multi-search.ts';
import type { CollectionStat } from './vector-stats.ts';
import type { SearchResult } from './types.ts';
import type { SearchFilters } from '../search/filters.ts';

export interface VectorSearchInput {
  query: string;
  type?: string;
  limit?: number;
  project?: string | null;
  /** Every search filter (type, project, org, tag); when given it replaces `type` and `project` for the checks after the store. */
  filters?: SearchFilters;
  model?: string;
}

export interface VectorSearchOutput {
  results: SearchResult[];
  total?: number;
  /** `model=multi`: what each collection did; `skipped` says why one gave nothing (#3176). */
  models?: ModelOutcome[];
}

export interface VectorStatsOutput {
  /** `count` and `collection` are the primary's; `collections` lists every configured one (#3177). */
  vector: { enabled: boolean; count: number; collection: string; collections?: CollectionStat[] };
  vectors?: Array<{ key: string; model: string; collection: string; count: number; enabled: boolean }>;
}

export interface VectorHealthOutput {
  status: 'ok' | 'degraded' | 'down';
  engines: Array<{ key: string; model: string; collection: string; ok: boolean; error?: string }>;
  checked_at: string;
}

export interface VectorIndexModelInfo {
  collection: string;
  model: string;
  adapter: VectorDBType;
  provider: EmbedderName;
  count?: number;
}

export type RebuildStrategy = 'replace' | 'delete-add' | 'upsert';

export interface VectorOperations {
  search(input: VectorSearchInput): Promise<VectorSearchOutput>;
  stats(timeoutMs?: number): Promise<VectorStatsOutput>;
  health(timeoutMs?: number): Promise<VectorHealthOutput>;
  modelStats(): Promise<Record<string, VectorIndexModelInfo>>;
  rebuildCollection(
    store: VectorStoreAdapter,
    docs: VectorDocument[],
    batchSize: number,
    onProgress?: (current: number) => void,
  ): Promise<{ strategy: RebuildStrategy }>;
  /** Add `docs` to a collection that holds other spaces' vectors: delete their ids, add them, touch nothing else (#3374). */
  upsertCollection(
    store: VectorStoreAdapter,
    docs: VectorDocument[],
    batchSize: number,
    onProgress?: (current: number) => void,
  ): Promise<{ strategy: RebuildStrategy }>;
  createStoreForModel(model: string): {
    store: VectorStoreAdapter;
    config: ReturnType<typeof getVectorStoreConfigByModel>;
  };
}
