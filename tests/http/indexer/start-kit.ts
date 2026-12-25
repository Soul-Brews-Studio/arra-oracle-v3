/** Shared fixtures for the POST /api/indexer/start tests: an in-memory indexer db, a seeded doc, a fake vector store. */
import { Database } from 'bun:sqlite';
import { Elysia } from 'elysia';
import { createTenantFetch, currentTenantId, TENANT_HEADER } from '@/middleware/tenant.ts';
import type { VectorDocument, VectorStoreAdapter } from '@/vector/types.ts';

export function tenantIndexerDb() {
  const sqlite = new Database(':memory:');
  sqlite.exec(`
    CREATE TABLE oracle_documents (
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, type TEXT NOT NULL,
      source_file TEXT NOT NULL, concepts TEXT NOT NULL, project TEXT,
      created_at INTEGER NOT NULL, usage_count INTEGER NOT NULL DEFAULT 0,
      last_accessed_at INTEGER, tier TEXT NOT NULL DEFAULT 'learning', previous_tier TEXT, archived_at INTEGER, said_by TEXT, posted_by TEXT, machine TEXT, said_at INTEGER, room TEXT, source_kind TEXT
    );
    CREATE TABLE node_field (tenant_id TEXT NOT NULL DEFAULT 'default', node_id TEXT NOT NULL, field TEXT NOT NULL, delta INTEGER NOT NULL DEFAULT 0, value_text TEXT, value_num REAL, PRIMARY KEY (node_id, field, delta)); CREATE VIRTUAL TABLE oracle_fts USING fts5(id UNINDEXED, content, concepts); CREATE TABLE oracle_document_content (id TEXT PRIMARY KEY NOT NULL, content TEXT NOT NULL);
    CREATE TABLE indexing_status (
      id INTEGER PRIMARY KEY, is_indexing INTEGER DEFAULT 0 NOT NULL,
      progress_current INTEGER DEFAULT 0, progress_total INTEGER DEFAULT 0,
      started_at INTEGER, completed_at INTEGER, error TEXT, repo_root TEXT, tenant_id TEXT
    );
    CREATE TABLE vector_index_manifest (
      id TEXT PRIMARY KEY, chunk_id TEXT NOT NULL, source_file TEXT NOT NULL,
      model_key TEXT NOT NULL, content_hash TEXT NOT NULL, updated_at INTEGER NOT NULL, indexed_at INTEGER NOT NULL
    );
    INSERT INTO indexing_status (id, is_indexing) VALUES (1, 0);
  `);
  return sqlite;
}

export function seedDoc(sqlite: Database, id: string, tenantId: string, content: string, createdAt: number) {
  sqlite.prepare(`
    INSERT INTO oracle_documents
      (id, tenant_id, type, source_file, concepts, project, created_at)
    VALUES (?, ?, 'learning', ?, '[]', ?, ?)
  `).run(id, tenantId, `ψ/${id}.md`, tenantId, createdAt);
  sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, content, 'tenant');
}

export function fakeStore(added: VectorDocument[]): VectorStoreAdapter {
  return {
    name: 'fake-indexer-store',
    connect: async () => {}, close: async () => {}, ensureCollection: async () => {},
    deleteCollection: async () => { added.splice(0, added.length); },
    addDocuments: async (docs) => { added.push(...docs); },
    deleteDocuments: async (ids) => {
      for (const id of ids) {
        const index = added.findIndex((doc) => doc.id === id);
        if (index >= 0) added.splice(index, 1);
      }
    },
    query: async () => ({ ids: [], documents: [], distances: [], metadatas: [] }),
    queryById: async () => ({ ids: [], documents: [], distances: [], metadatas: [] }),
    getStats: async () => ({ count: added.length }),
    getCollectionInfo: async () => ({ count: added.length, name: 'fake-indexer-store' }),
  };
}


/** POST /api/indexer/start through the tenant fetch layer (header optional) with fake stores; waits for the task. */
export async function runStart(sqlite: Database, opts: {
  tenant?: string;
  stores?: { main: VectorDocument[]; entities: VectorDocument[] };
  withoutDelete?: boolean;
  factoryTenants?: Array<string | undefined>;
  headers?: Record<string, string>;
  models?: Record<string, unknown>;
  model?: string;
} = {}) {
  const stores = opts.stores ?? { main: [], entities: [] };
  const tasks: Promise<void>[] = [];
  const app = new Elysia().use((await import('@/routes/indexer/start.ts')).default.with({
    createDb: () => ({ sqlite } as any),
    createStore: (preset: any) => {
      opts.factoryTenants?.push(currentTenantId());
      const store = fakeStore(String(preset.collection).endsWith('_entities') ? stores.entities : stores.main);
      if (opts.withoutDelete) delete (store as any).deleteDocuments;
      return store;
    },
    getModels: () => (opts.models ?? { nomic: { collection: 'test', model: 'nomic-embed-text' } }) as any,
    runInBackground: (task) => tasks.push(task),
  }));
  const res = await createTenantFetch((request) => app.handle(request))(new Request('http://local/api/indexer/start', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(opts.tenant ? { [TENANT_HEADER]: opts.tenant } : {}), ...opts.headers },
    body: JSON.stringify({ model: opts.model ?? 'nomic', batchSize: 10 }),
  }));
  const body = await res.json() as Record<string, any>;
  await Promise.all(tasks);
  const status = sqlite.prepare('SELECT error FROM indexing_status WHERE id = 1').get() as { error: string | null };
  return { res, body, stores, error: status.error };
}

export const vec = (id: string, tenant: string): VectorDocument => ({ id, document: `old ${id}`, metadata: { tenant_id: tenant } });
