/**
 * `host.vector` (#3153): core's configured embedder and vector store (`src/vector/factory.ts`), so a plugin never builds
 * its own connection or reads `vector-server.json`. `models()` lists the collections without their endpoints or keys;
 * `search` and `connect(model).query` are the store's `query` (what `GET /api/memory/fanout` calls per collection);
 * `embed` is the collection's own embedder; `connect().queryById` is the adapter's own, the neighbours of a stored document (no
 * embedding). Writing (`addDocuments`, `deleteDocuments`, `compact`) needs `host.write: ["vector"]`:
 * the same vectors the indexer writes, so a plugin that writes under its own id prefix (memory-tiers: `memory:<id>`)
 * leaves them behind when it is removed.
 * Write by id (#3388, vector-ownership.ts): `addDocuments` and `deleteDocuments` refuse an id another space owns (its row, or the stored
 * stamp of a rowless vector), and the check and the write are one critical section per collection; `compact` is the host's (no space header).
 * Tenant rule (#3383, #3388): answers drop a hit another tenant or a private space owns (its document row, or a tenant tag in the
 * vector's metadata). A vector with no document row (`memory:<id>`) belongs to the space its metadata `tenant_id` names; an unstamped
 * one is the default space's. `addDocuments` always stamps `tenant_id` with the calling space (`default` with no header): a
 * `tenant_id` the plugin put in the metadata is never kept.
 */
import { privateTenantWrite } from '@/indexer/private-docs.ts';
import { activeTenantId, currentTenantId } from '@/middleware/tenant.ts';
import { primaryModelKey } from '@/vector/primary-model.ts';
import { tenantScopedStore } from '@/routes/vector/tenant-filter-hits.ts';
import type { StoredGuard } from '@/vector/adapter.ts';
import { writeOwned, type OwnershipReader } from './vector-ownership.ts';
import type { HostVector, HostVectorHits, HostVectorModel, HostVectorStore } from './types.ts';

type Preset = HostVectorModel & Record<string, unknown>;
/** What the factory gives: replaced in tests (`setHostVectorBackend`) so no embedder or store of the machine is touched. */
export interface HostVectorBackend {
  models(): Record<string, Preset>;
  store(model: string, models: Record<string, Preset>): Promise<StoreLike>;
  embedder(model: string, models: Record<string, Preset>): { embed(texts: string[], type?: 'query' | 'passage'): Promise<number[][]> };
}
type StoreLike = OwnershipReader & {
  query(text: string, limit?: number, where?: Record<string, string | number>): Promise<HostVectorHits>;
  queryById?(id: string, nResults?: number): Promise<HostVectorHits>;
  addDocuments(docs: Array<{ id: string; document: string; metadata: Record<string, string | number>; vector?: number[] }>): Promise<void>;
  deleteDocuments?(ids: string[]): Promise<void>;
  addDocumentsGuarded?(docs: Array<{ id: string; document: string; metadata: Record<string, string | number>; vector?: number[] }>, guard: StoredGuard): Promise<void>;
  deleteDocumentsGuarded?(ids: string[], guard: StoredGuard): Promise<void>;
  ensureCollection?(): Promise<void>;
  compact?(): Promise<{ before?: number; after?: number }>;
};
const ensured = new WeakSet<object>();

let override: HostVectorBackend | null = null;
export function setHostVectorBackend(backend: HostVectorBackend | null): void { override = backend; }

async function backend(): Promise<HostVectorBackend> {
  if (override) return override;
  const factory = await import('@/vector/factory.ts');
  return {
    models: () => factory.getEmbeddingModels() as unknown as Record<string, Preset>,
    store: (model, models) => factory.ensureVectorStoreConnected(model, models as never) as unknown as Promise<StoreLike>,
    embedder: (model, models) => factory.createEmbedderForModel(models[model] as never),
  };
}

/** Core's own rule (`resolveModelKey`: the primary collection), except a name that is not configured is an error here, not the default. */
function resolveKey(model: string | undefined, models: Record<string, Preset>): string {
  if (model !== undefined) {
    if (!models[model]) throw new Error(`host.vector: no embedding model "${model}" (configured: ${Object.keys(models).join(', ') || 'none'})`);
    return model;
  }
  const key = Object.keys(models).length ? primaryModelKey(models) : undefined;
  if (!key) throw new Error('host.vector: no embedding models configured');
  return key;
}

/** The configured collections as core's indexer queue takes them (`host.indexing`). */
export async function configuredVectorModels(): Promise<Record<string, { collection: string }>> { return (await backend()).models(); }

const publicModels = (models: Record<string, Preset>): Record<string, HostVectorModel> =>
  Object.fromEntries(Object.entries(models).map(([key, m]) => [key, { collection: m.collection, model: m.model, ...(m.adapter ? { adapter: m.adapter } : {}) }]));

/** Keep the hits whose metadata equals every key of `where`, the four arrays in step. */
function whereFilter(hits: HostVectorHits, where: Record<string, string | number>): HostVectorHits {
  const keep = hits.ids.map((_, i) => Object.entries(where).every(([key, value]) => hits.metadatas[i]?.[key] === value));
  const pick = <T>(items: T[] | undefined): T[] => (items ?? []).filter((_, i) => keep[i]);
  return { ids: pick(hits.ids), documents: pick(hits.documents), metadatas: pick(hits.metadatas), distances: pick(hits.distances) };
}

export function createHostVector(plugin: string, canWrite: boolean): HostVector {
  const open = async (model?: string): Promise<{ store: StoreLike; lock: string }> => {
    const b = await backend(); const models = b.models(); const key = resolveKey(model, models);
    return { store: tenantScopedStore(await b.store(key, models), 'plugin'), lock: models[key].collection || key }; // narrow every answer (#3383, #3388)
  };
  const refuse = () => new Error(`plugin ${plugin} cannot write vectors: add "host": { "write": ["vector"] } to its plugin.json`);
  const connected = ({ store, lock }: { store: StoreLike; lock: string }): HostVectorStore => ({
    query: (query, limit, where) => store.query(query, limit, where),
    queryById: async (id, limit, opts) => {
      if (typeof id !== 'string' || !id) throw new Error('host.vector.queryById needs a document id');
      if (!store.queryById) throw new Error('host.vector: this vector store cannot look a document up by id');
      const hits = await store.queryById(id, limit);
      return opts?.where ? whereFilter(hits, opts.where) : hits;
    },
    addDocuments: async (documents) => {
      if (!canWrite) throw refuse();
      if (privateTenantWrite()) throw new Error('private space is keyword-only: no vectors (#3383)');
      if (store.ensureCollection && !ensured.has(store)) { await store.ensureCollection(); ensured.add(store); } // the indexer daemon did this before its first write
      const { sqlite } = await import('@/db/index.ts');
      const { dropPrivate } = await import('@/indexer/private-docs.ts');
      const tenant = activeTenantId(); // every vector says whose it is, `default` too: the stamp is the caller's space, never the plugin's word (#3388)
      // a document the plugin itself tags with a private space is dropped first (#3383); then the plugin's tag is replaced
      const kept = dropPrivate(sqlite, documents).map((d) => ({ ...d, metadata: { ...d.metadata, tenant_id: tenant } }));
      const guarded = store.addDocumentsGuarded;
      await writeOwned(lock, store, kept.map((d) => d.id), 'nothing was written', { // a write by id replaces what is stored under it
        plain: () => store.addDocuments(kept), ...(guarded ? { guarded: (guard: StoredGuard) => guarded(kept, guard) } : {}),
      });
    },
    deleteDocuments: async (ids) => {
      if (!canWrite) throw refuse();
      if (!store.deleteDocuments) throw new Error('host.vector: this vector store cannot delete single documents');
      const plain = store.deleteDocuments, guarded = store.deleteDocumentsGuarded;
      await writeOwned(lock, store, ids, 'nothing was deleted', { // the store is shared by every space (#3388)
        plain: () => plain(ids), ...(guarded ? { guarded: (guard: StoredGuard) => guarded(ids, guard) } : {}),
      });
    },
    compact: async () => {
      if (!canWrite) throw refuse();
      // Compaction rewrites the whole shared store, every space's vectors included: the host (no space header) only (#3388).
      if (currentTenantId()) throw new Error('host.vector: compact() rewrites the shared store; it is not available inside a named space (#3388)');
      if (!store.compact) return { ms: 0, skipped: true };
      const started = performance.now();
      const stats = await store.compact();
      return { ...(stats?.before !== undefined ? { before: stats.before } : {}), ...(stats?.after !== undefined ? { after: stats.after } : {}), ms: Math.round(performance.now() - started) };
    },
  });
  return {
    models: async () => publicModels((await backend()).models()),
    search: async (query, opts) => (await open(opts?.model)).store.query(query, opts?.limit, opts?.where),
    embed: async (texts, opts) => {
      const b = await backend(); const models = b.models();
      return b.embedder(resolveKey(opts?.model, models), models).embed(texts, opts?.type);
    },
    connect: async (model) => connected(await open(model)),
  };
}
