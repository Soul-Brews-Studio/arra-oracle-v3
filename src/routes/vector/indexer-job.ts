/**
 * Vector indexer state and helpers shared by the /api/vector/index/* and /api/vector/models routes.
 * Indexing runs inside the vector sidecar.
 *
 * Moves indexing out of the main server so LanceDB writes don't contend
 * with oracle.db reads/writes on the same process. oracle.db is opened
 * READ-ONLY here (inherits ORACLE_VECTOR_READONLY=1 from the sidecar env).
 *
 * Routes: index-start.ts, index-status.ts, index-stop.ts, index-models.ts, models.ts.
 */

import { runWithTenant } from '@/middleware/tenant.ts';
import {
  createVectorStoreForModel,
  getEmbeddingModels,
  type EmbeddingModelConfig,
} from '@/vector/factory.ts';
import type { VectorDocument, VectorStoreAdapter } from '@/vector/types.ts';
import { loadVectorIndexDocuments, type VectorIndexSource } from './indexer-source.ts';
import { proxyVectorIndexer } from './indexer-proxy.ts';
import { localVectorOperations } from '@/server/vector-operations.ts';
import type { RebuildStrategy } from '@/server/vector-operation-types.ts';

type VectorModelEntry = { collection: string; model: string; adapter: string; provider?: string; count?: number };

export type StartBody = {
  model?: string;
  batchSize?: number;
  source?: string;
  repoRoot?: string;
};

export interface VectorModelsEndpointOptions {
  getModels?: () => Record<string, EmbeddingModelConfig>;
  createStore?: (preset: EmbeddingModelConfig) => Pick<VectorStoreAdapter, 'connect' | 'getStats' | 'close'>;
}

function providerFor(preset: EmbeddingModelConfig): string {
  return preset.provider ?? preset.embedder?.backend ?? 'ollama';
}

async function readVectorModels(options: VectorModelsEndpointOptions = {}) {
  const models = (options.getModels ?? getEmbeddingModels)();
  const createStore = options.createStore ?? createVectorStoreForModel;
  const result: Record<string, VectorModelEntry> = {};

  for (const [key, preset] of Object.entries(models)) {
    const entry: VectorModelEntry = {
      collection: preset.collection,
      model: preset.model,
      adapter: preset.adapter || 'lancedb',
      provider: providerFor(preset),
    };

    let store: Pick<VectorStoreAdapter, 'connect' | 'getStats' | 'close'> | undefined;
    try {
      store = runWithTenant(undefined, () => createStore(preset)); // the shared store, where every run writes (#3388)
      await store.connect();
      const stats = await store.getStats();
      entry.count = stats.count;
    } catch {
      entry.count = 0;
    } finally {
      await store?.close().catch(() => {});
    }

    result[key] = entry;
  }

  return { models: result };
}

export interface IndexJob {
  jobId: string;
  model: string;
  status: 'indexing' | 'stopping' | 'completed' | 'error' | 'idle' | 'stopped';
  current: number;
  total: number;
  startedAt: number;
  completedAt?: number;
  error?: string;
  strategy?: RebuildStrategy;
  source?: Exclude<VectorIndexSource, 'auto'>;
  repoRoot?: string;
  models?: string[];
  /** The space whose request started the job (#3388); a job from before this field reads as the default space's. */
  space?: string;
}

/** The one indexing job this process runs, and the job id an operator asked to stop. `remote` is the job this server
 *  started on the vector sidecar and for which space: the sidecar has no spaces of its own. */
export const indexer: { job: IndexJob; stopRequestedJobId: string | null; remote: { jobId: string; space: string } | null } = {
  job: {
    jobId: '',
    model: '',
    status: 'idle',
    current: 0,
    total: 0,
    startedAt: 0,
  },
  stopRequestedJobId: null,
  remote: null,
};

export const rebuildVectorCollection = localVectorOperations.rebuildCollection.bind(localVectorOperations) as (
  store: VectorStoreAdapter,
  docs: VectorDocument[],
  batchSize: number,
  onProgress?: (current: number) => void,
) => Promise<{ strategy: RebuildStrategy }>;

export async function runIndexJob(jobId: string, input: StartBody, modelKeys: string[], batchSize: number, shared = true) {
  try {
    const loaded = loadVectorIndexDocuments({ source: input.source, repoRoot: input.repoRoot });
    indexer.job.source = loaded.source;
    indexer.job.repoRoot = loaded.repoRoot;
    indexer.job.total = loaded.docs.length * modelKeys.length;

    for (const [modelIndex, key] of modelKeys.entries()) {
      if (indexer.stopRequestedJobId === jobId) break;
      const { store } = localVectorOperations.createStoreForModel(key);
      try {
        const offset = modelIndex * loaded.docs.length;
        const progress = (current: number) => { indexer.job.current = offset + current; };
        // The shared store also holds other spaces' vectors: add this run's documents, never replace it (#3374).
        // A named run also writes the shared store (#3388), so it upserts too: its docs carry tenant_id metadata.
        const rebuild = !shared || loaded.othersHaveDocs
          ? await localVectorOperations.upsertCollection(store, loaded.docs, batchSize, progress)
          : await localVectorOperations.rebuildCollection(store, loaded.docs, batchSize, progress);
        indexer.job.strategy = rebuild.strategy;
      } finally {
        try { await store.close(); } catch {}
      }
    }

    if (indexer.stopRequestedJobId === jobId) {
      indexer.job.status = 'stopped';
      indexer.job.error = 'Stopped by operator';
    } else {
      indexer.job.status = 'completed';
    }
    indexer.job.completedAt = Date.now();
  } catch (e) {
    indexer.job.status = 'error';
    indexer.job.error = e instanceof Error ? e.message : String(e);
    indexer.job.completedAt = Date.now();
  }
}

export function jobStatus() {
  const elapsed = indexer.job.startedAt ? (Date.now() - indexer.job.startedAt) / 1000 : 0;
  const docsPerSec = elapsed > 0 && indexer.job.current > 0 ? +(indexer.job.current / elapsed).toFixed(1) : 0;
  const remaining = indexer.job.total - indexer.job.current;
  const eta = docsPerSec > 0 ? Math.ceil(remaining / docsPerSec) : 0;
  return { ...indexer.job, docsPerSec, eta };
}

const IDLE_VIEW = { jobId: '', model: '', status: 'idle' as IndexJob['status'], current: 0, total: 0, startedAt: 0, docsPerSec: 0, eta: 0 };
const count = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
const STATES = ['indexing', 'stopping', 'completed', 'error', 'idle', 'stopped'];

/**
 * What a caller who is not the store admin sees of a job (#3388): its state and counts when the job is its own space's,
 * else an idle job (`jobSpace` null: nobody's). Never the model, the source path, the error text or the timing. The other keys keep the response's
 * shape for Studio and are always empty. `job` may be the sidecar's answer, so nothing in it is trusted to be there.
 */
export function spaceJobView(job: unknown, jobSpace: string | null, viewer: string) {
  const j = (job && typeof job === 'object' ? job : {}) as Record<string, unknown>;
  if (jobSpace !== viewer) return { ...IDLE_VIEW };
  const status = (STATES.includes(j.status as string) ? j.status : 'idle') as IndexJob['status'];
  return { ...IDLE_VIEW, status, current: count(j.current), total: count(j.total) };
}

/**
 * The handler of GET /api/vector/index/models and GET /api/vector/models. With getModels or createStore
 * (tests) it reads those models directly; otherwise it asks the vector proxy first, then the local stores.
 */
export function modelsHandler(options: VectorModelsEndpointOptions = {}) {
  if (options.getModels || options.createStore) return () => readVectorModels(options);
  return async ({ set }: { set: { status?: number | string } }) => {
    const remote = await proxyVectorIndexer('models', set);
    if (remote) return remote;
    return { models: await localVectorOperations.modelStats() };
  };
}
