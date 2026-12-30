import { and, inArray } from 'drizzle-orm';
import { db, oracleDocuments, sqlite } from '../db/index.ts';
import { legacyFilters, needsPostFilter, singleType } from '../search/filters.ts';
import { allowedDocIds, otherTenantIds } from '../search/filters-sql.ts';
import { nearest } from '../search/nearest.ts';
import { FIRST_FACTOR, fetchPastFilters } from '../search/vector-filter.ts';
import { activeTenantId, currentTenantId, runWithTenant } from '../middleware/tenant.ts';
import { spaceVectorCount } from '../vector/space-count.ts';
import {
  createVectorStore,
  ensureVectorStoreConnected,
  getEmbeddingModels,
  getVectorStoreConfigByModel,
} from '../vector/factory.ts';
import { localNativeVectorDisabledReason, localVectorIndexMissingReason } from '../vector/cpu-capabilities.ts';
import { searchEveryModel } from '../vector/multi-search.ts';
import { selectVectorSearchModelKeys } from '../vector/model-selection.ts';
import { primaryModelKey } from '../vector/primary-model.ts';
import { cosineDistanceToSimilarity } from '../vector/scoring.ts';
import type { VectorStoreAdapter } from '../vector/types.ts';
import type { SearchResult } from './types.ts';
import type { VectorIndexModelInfo, VectorOperations, VectorSearchInput } from './vector-operation-types.ts';
import { withYieldingTimeout } from '../util/yielding-timeout.ts';
import { collectionStats } from './vector-stats.ts';
import { openRow } from '@/indexer/closed-notes.ts';

function modelKeys(model?: string): Array<string | undefined> {
  return selectVectorSearchModelKeys(model, getEmbeddingModels());
}

async function searchOneModel(input: VectorSearchInput, model: string | undefined): Promise<SearchResult[]> {
  const modelName = model || primaryModelKey(getEmbeddingModels());
  const client = await ensureVectorStoreConnected(model);
  const limit = input.limit ?? 10;
  const filters = input.filters ?? legacyFilters(input.type, input.project);
  const type = singleType(filters);
  const tenantId = currentTenantId();
  // A named space checks every hit against oracle_documents (type included), so the store is not asked to filter by type:
  // vectors written through host.documents.put carry no type in their metadata, and a store-side type filter dropped them all.
  const whereFilter = type !== 'all' && !tenantId ? { type } : undefined;

  // A store knows nothing of projects, orgs or tags: its hits are checked against oracle_documents, and it is asked
  // again, wider, when too few survive (src/search/vector-filter.ts).
  const checked = !!tenantId || needsPostFilter(filters);
  const { results: vectorRows, allowed } = await fetchPastFilters(
    limit,
    (k) => nearest(client, JSON.stringify([input.query, whereFilter]), k, checked ? FIRST_FACTOR : 1, (n) => client.query(input.query, n, whereFilter)),
    checked ? (ids) => allowedDocIds(sqlite, ids, tenantId, filters) : null,
    checked, // a tenant drops hits too: ask wider when too few of the nearest are its own
  );
  if (!vectorRows.ids || vectorRows.ids.length === 0) return [];
  // No tenant header = the default tenant (#3313): another tenant's note never answers.
  const foreign = tenantId ? null : otherTenantIds(sqlite, vectorRows.ids, activeTenantId());

  const rowOf = new Map<string, { project: string | null; type: string; sourceFile: string }>();
  db.select({ id: oracleDocuments.id, project: oracleDocuments.project, type: oracleDocuments.type, sourceFile: oracleDocuments.sourceFile })
    .from(oracleDocuments)
    .where(and(inArray(oracleDocuments.id, vectorRows.ids.filter((id: string) => !allowed || allowed.has(id))), openRow(db)))
    .all()
    .forEach((r) => rowOf.set(r.id, r));

  return vectorRows.ids
    .map((id: string, i: number) => {
      const distance = vectorRows.distances?.[i] || 0;
      return {
        id,
        type: vectorRows.metadatas?.[i]?.type || rowOf.get(id)?.type || 'unknown',
        content: vectorRows.documents?.[i] || '',
        source_file: vectorRows.metadatas?.[i]?.source_file || rowOf.get(id)?.sourceFile || '',
        concepts: [],
        project: rowOf.get(id)?.project,
        source: 'vector' as const,
        score: cosineDistanceToSimilarity(distance),
        distance,
        model: modelName,
      };
    })
    .filter((r) => (!allowed || allowed.has(r.id)) && !foreign?.has(r.id))
    .slice(0, limit);
}

/** Why a collection cannot answer a multi search (no native engine, no index yet), or undefined when it can. */
function unavailableReason(key: string): string | undefined {
  const cfg = getVectorStoreConfigByModel(key);
  return localNativeVectorDisabledReason(cfg.type) || localVectorIndexMissingReason(cfg);
}

async function rowsOf(key: string): Promise<number> {
  return (await (await ensureVectorStoreConnected(key)).getStats()).count;
}

/** `model=multi`: every enabled collection, primary first; one that is down or empty is skipped, the rest fused by rank (#3176). */
async function searchMulti(input: VectorSearchInput) {
  const keys = modelKeys('multi').filter((key): key is string => key !== undefined);
  const { results, models, failures } = await searchEveryModel(keys, {
    searchOne: async (key) => {
      const reason = unavailableReason(key);
      if (reason) throw new Error(reason);
      return searchOneModel(input, key);
    },
    rows: rowsOf,
  });
  if (results.length === 0 && failures.length === keys.length && failures.length > 0) throw failures[0];
  return { results, models };
}

export const localVectorOperations: VectorOperations = {
  async search(input) {
    if (input.model === 'multi') return searchMulti(input);
    const settled = await Promise.allSettled(modelKeys(input.model).map(model => searchOneModel(input, model)));
    const results: SearchResult[] = [];
    const failures: unknown[] = [];
    for (const result of settled) {
      if (result.status === 'fulfilled') results.push(...result.value);
      else failures.push(result.reason);
    }
    if (results.length === 0 && failures.length > 0) throw failures[0];
    return { results };
  },

  async stats(timeoutMs = parseInt(process.env.ORACLE_CHROMA_TIMEOUT || '5000', 10)) {
    const models = getEmbeddingModels();
    const collections = await collectionStats(timeoutMs);
    const engines = Object.entries(models).map(([key, preset]) => {
      const rows = collections.find(c => c.key === key)?.rows ?? null;
      return { key, model: preset.model, collection: preset.collection, count: rows ?? 0, enabled: rows !== null };
    });

    const primary = engines.find(e => e.key === primaryModelKey(models)) || engines[0];
    return {
      vector: {
        enabled: primary?.enabled ?? false,
        count: primary?.count ?? 0,
        collection: primary?.collection ?? 'oracle_knowledge_bge_m3',
        collections,
      },
      vectors: engines,
    };
  },

  async health(timeoutMs = parseInt(process.env.ORACLE_VECTOR_HEALTH_TIMEOUT || '2000', 10)) {
    const models = getEmbeddingModels();
    const engines: Array<{ key: string; model: string; collection: string; ok: boolean; error?: string }> = [];

    await Promise.all(Object.entries(models).map(async ([key, preset]) => {
      try {
        const cfg = getVectorStoreConfigByModel(key);
        const unavailable = localNativeVectorDisabledReason(cfg.type) || localVectorIndexMissingReason(cfg);
        if (unavailable) {
          engines.push({ key, model: preset.model, collection: preset.collection, ok: false, error: unavailable });
          return;
        }
        // one limit for both: a busy or closing store makes a connect wait as well
        await withYieldingTimeout(ensureVectorStoreConnected(key).then((store) => store.getStats()), timeoutMs);
        engines.push({ key, model: preset.model, collection: preset.collection, ok: true });
      } catch (error) {
        engines.push({ key, model: preset.model, collection: preset.collection, ok: false, error: error instanceof Error ? error.message : String(error) });
      }
    }));

    const okCount = engines.filter(e => e.ok).length;
    const status: 'ok' | 'degraded' | 'down' = okCount === engines.length ? 'ok' : okCount === 0 ? 'down' : 'degraded';
    return { status, engines, checked_at: new Date().toISOString() };
  },

  async modelStats() {
    const models = getEmbeddingModels();
    const result: Record<string, VectorIndexModelInfo> = {};
    for (const key of Object.keys(models)) {
      const storeConfig = getVectorStoreConfigByModel(key);
      const entry: VectorIndexModelInfo = {
        collection: storeConfig.collectionName ?? key,
        model: storeConfig.embeddingModel ?? key,
        adapter: storeConfig.type ?? 'lancedb',
        provider: storeConfig.embeddingProvider ?? 'ollama',
      };
      let store: VectorStoreAdapter | null = null;
      try {
        store = runWithTenant(undefined, () => createVectorStore(storeConfig)); // the shared store, where every run writes (#3388)
        await store.connect();
        const stats = await store.getStats();
        entry.count = spaceVectorCount(stats.count);
      } catch {
        entry.count = 0;
      } finally {
        try { await store?.close(); } catch {}
      }
      result[key] = entry;
    }
    return result;
  },

  async rebuildCollection(store, docs, batchSize, onProgress = () => {}) {
    await store.connect();

    if (typeof store.replaceDocuments === 'function') {
      await store.replaceDocuments(docs);
      onProgress(docs.length);
      return { strategy: 'replace' };
    }

    try { await store.deleteCollection(); } catch {}
    await store.ensureCollection();

    for (let i = 0; i < docs.length; i += batchSize) {
      const batch = docs.slice(i, i + batchSize);
      await store.addDocuments(batch);
      onProgress(Math.min(i + batch.length, docs.length));
    }

    return { strategy: 'delete-add' };
  },

  async upsertCollection(store, docs, batchSize, onProgress = () => {}) {
    if (typeof store.deleteDocuments !== 'function') {
      throw new Error("this vector store cannot update in place; a rebuild scoped to one space would erase other spaces' vectors");
    }
    await store.connect();
    await store.ensureCollection();
    for (let i = 0; i < docs.length; i += batchSize) {
      const batch = docs.slice(i, i + batchSize);
      await store.deleteDocuments(batch.map((doc) => doc.id));
      await store.addDocuments(batch);
      onProgress(Math.min(i + batch.length, docs.length));
    }
    return { strategy: 'upsert' };
  },

  createStoreForModel(model) {
    const config = getVectorStoreConfigByModel(model);
    // The shared store, whatever space asked: opened outside any tenant so tenantDataPath never moves it to tenants/<id>/ (#3388).
    return { store: runWithTenant(undefined, () => createVectorStore(config)), config };
  },
};
