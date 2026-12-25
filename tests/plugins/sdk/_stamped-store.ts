/** An in-memory vector store for the host.vector ownership tests (#3388): it keeps id -> metadata and reads it back by id, as the local engines do. */
import { setHostVectorBackend } from '@/plugins/sdk/vector.ts';

type Doc = { id: string; document: string; metadata: Record<string, string | number> };

export interface StampedStoreOptions {
  /** false: no by-id read at all (a remote store) */
  readsById?: boolean;
  /** with `readsById: false`: the store answers `getStats` and a whole export, as the proxy store does; `exportCap` rows at most */
  exports?: boolean; exportCap?: number;
  /** every read and write of the store takes this long, so two calls can cross */
  slowMs?: number;
  /** a delete takes this much longer still, so it lands after a write that began with it */
  deleteSlowMs?: number;
}

export function stampedStore(seed: Record<string, Record<string, string | number>>, opts: StampedStoreOptions = {}) {
  const held = new Map<string, Doc>(Object.entries(seed).map(([id, metadata]) => [id, { id, document: `seed ${id}`, metadata }]));
  const wait = () => (opts.slowMs ? new Promise((resolve) => setTimeout(resolve, opts.slowMs)) : Promise.resolve());
  const store = {
    query: async () => ({ ids: [], documents: [], metadatas: [], distances: [] }),
    addDocuments: async (docs: Doc[]) => { await wait(); for (const d of docs) held.set(d.id, d); },
    deleteDocuments: async (ids: string[]) => { await wait(); if (opts.deleteSlowMs) await new Promise((resolve) => setTimeout(resolve, opts.deleteSlowMs)); for (const id of ids) held.delete(id); },
    ...(opts.readsById === false ? {} : {
      getMetadataByIds: async (ids: string[]) => {
        await wait();
        const found = ids.filter((id) => held.has(id));
        return { ids: found, metadatas: found.map((id) => held.get(id)!.metadata) };
      },
    }),
    ...(opts.exports ? {
      getStats: async () => ({ count: held.size }),
      getAllEmbeddings: async () => {
        const rows = [...held.values()].slice(0, opts.exportCap ?? held.size);
        return { ids: rows.map((d) => d.id), embeddings: rows.map(() => [0]), metadatas: rows.map((d) => d.metadata) };
      },
    } : {}),
  };
  setHostVectorBackend({ models: () => ({ m: { collection: 'c', model: 'm' } }), store: async () => store, embedder: () => ({ embed: async (t) => t.map(() => [0]) }) });
  return held;
}

/** Tenants cedar and maple, each with one document row (`cedar-1`, `maple-1`). */
export function seedSpaces(dbMod: { sqlite: any; db: any; oracleDocuments: any }): void {
  const now = Date.now();
  for (const id of ['cedar', 'maple']) {
    dbMod.sqlite.prepare('INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(id, id, 'active', now, now);
    dbMod.db.insert(dbMod.oracleDocuments).values({
      id: `${id}-1`, tenantId: id, type: 'learning', sourceFile: `ψ/${id}-1.md`, concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now,
    }).run();
  }
}
