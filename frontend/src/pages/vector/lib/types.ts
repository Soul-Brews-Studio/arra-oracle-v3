import type { EmbedderHealthRow } from './embedders';

// Response shapes for /api/v1/vector/* as the live backend returns them (checked on
// 127.0.0.1:47790, 2026-12-05). Every field the backend may omit is optional.

export interface VectorIndexModelEntry {
  collection: string;
  model: string;
  adapter: string;
  provider?: string;
  count?: number;
}
export interface VectorIndexModelsResponse { models: Record<string, VectorIndexModelEntry> }

export interface VectorHealthEngine {
  key?: string;
  model?: string;
  collection?: string;
  adapter?: string;
  /** The registered embedding service this collection embeds through; absent = the built-in backend. */
  embedderService?: string;
  ok?: boolean;
  error?: string;
}
export type VectorProviderHealth = { type: string; status: 'green' | 'red'; available: boolean; detail?: string };
export type VectorStorageHealth = { adapter: string; status: 'green' | 'red'; healthy: number; total: number; detail?: string };
export type VectorServiceHealthRow = {
  name: string;
  type: string;
  endpoint?: string;
  status: 'green' | 'yellow' | 'red';
  available: boolean;
  health?: { status?: string; error?: string; checkedAt?: string };
};
export type VectorFreshness = {
  status: 'fresh' | 'empty' | 'stale';
  totalIndexed: number;
  sourceDocs?: number;
  docsPending?: number;
  lastIndexed?: string;
};
export interface VectorHealthResponse {
  status?: string;
  engines?: VectorHealthEngine[];
  checked_at?: string;
  error?: string;
  providers?: VectorProviderHealth[];
  services?: VectorServiceHealthRow[];
  embedders?: EmbedderHealthRow[];
  storage?: VectorStorageHealth[];
  freshness?: VectorFreshness;
}

export type VectorIndexJobStatus = 'idle' | 'indexing' | 'stopping' | 'stopped' | 'completed' | 'error';
export interface VectorIndexStatusResponse {
  jobId: string;
  model: string;
  status: VectorIndexJobStatus;
  current: number;
  total: number;
  startedAt: number;
  completedAt?: number;
  error?: string;
  docsPerSec: number;
  eta: number;
}
export interface VectorIndexStartResponse { jobId: string; status: string; model: string; batchSize?: number }

export type ProviderCost = { provider?: string; model?: string; estimatedUsd?: number; note?: string };
export interface VectorCostEstimate {
  docs: number;
  tokensPerDoc: number;
  totalTokens: number;
  provider: string;
  model: string;
  estimatedUsd: number;
  formula: string;
  note?: string;
  recommendation?: string;
  fallbackSummary?: string;
  availableProviders?: string[];
  providerEstimates?: Record<string, ProviderCost>;
}
export type CostWindow = {
  apiCalls: number;
  estimatedUsd: number;
  inputTokens: number;
  providers?: Record<string, { apiCalls: number; estimatedUsd: number; inputTokens: number; provider?: string }>;
};
export interface VectorCostTracking { breakdown?: { daily?: CostWindow }; usage?: unknown[] }

export interface VectorSearchParams {
  q: string;
  limit?: number;
  offset?: number;
  type?: string;
  project?: string;
  model?: string;
}
export interface VectorSearchResult {
  id: string;
  content: string;
  title?: string;
  type?: string;
  source_file?: string;
  concepts?: string[];
  model?: string;
  distance?: number;
  score?: number;
}
export interface VectorSearchResponse {
  results: VectorSearchResult[];
  total: number;
  query?: string;
  collection?: string;
  vectorAvailable?: boolean;
}

export interface VectorStatsResponse {
  total?: number;
  vector?: { enabled?: boolean; count?: number; collection?: string };
}

export type VectorProvider = {
  type: string;
  available: boolean;
  configured?: boolean;
  status?: string;
  models?: string[];
  error?: string;
};
export type VectorProviderTestResult = { success: boolean; provider: string; dimensions?: number; error?: string };
export type VectorServiceHealth = { status: string; checkedAt?: string; error?: string };
export type VectorService = {
  name: string;
  type: 'builtin' | 'proxy';
  endpoint?: string;
  health?: VectorServiceHealth;
};

export type LoadState = 'idle' | 'loading' | 'ready' | 'error';

export function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
