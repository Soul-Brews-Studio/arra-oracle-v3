// Shared fixtures for the #3383 private-space tests: a temp sqlite with the tables they touch, and an in-memory vector store.
import { Database } from 'bun:sqlite';
import type { VectorDocument } from '@/vector/types.ts';

export function privateDb(): Database {
  const sqlite = new Database(':memory:');
  sqlite.exec(`
    CREATE TABLE oracle_documents (
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'learning',
      source_file TEXT NOT NULL, concepts TEXT NOT NULL, created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL, indexed_at INTEGER NOT NULL, project TEXT
    );
    CREATE VIRTUAL TABLE oracle_fts USING fts5(id UNINDEXED, content, concepts);
    CREATE TABLE oracle_document_content (id TEXT PRIMARY KEY NOT NULL, content TEXT NOT NULL);
    CREATE TABLE oracle_entity_links (
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, document_id TEXT NOT NULL,
      entity TEXT NOT NULL, entity_key TEXT NOT NULL, weight INTEGER NOT NULL,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    CREATE TABLE vector_index_manifest (
      id TEXT PRIMARY KEY, chunk_id TEXT NOT NULL, source_file TEXT NOT NULL, model_key TEXT NOT NULL,
      content_hash TEXT NOT NULL, updated_at INTEGER NOT NULL, indexed_at INTEGER NOT NULL
    );
    CREATE TABLE indexing_jobs (
      id TEXT PRIMARY KEY, doc_id TEXT NOT NULL, model_key TEXT NOT NULL, collection TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT 0,
      claimed_at INTEGER, finished_at INTEGER, error TEXT
    );
  `);
  return sqlite;
}

export function seedDoc(sqlite: Database, id: string, tenantId: string, content = 'Alpha Project uses Cloudflare Workers'): void {
  const now = Date.now();
  sqlite.prepare(`INSERT INTO oracle_documents (id, tenant_id, source_file, concepts, created_at, updated_at, indexed_at, project)
    VALUES (?, ?, ?, '["Alpha Project"]', ?, ?, ?, ?)`).run(id, tenantId, `ψ/memory/${id}.md`, now, now, now, tenantId);
  sqlite.prepare('INSERT INTO oracle_fts(id, content, concepts) VALUES (?, ?, ?)').run(id, content, 'Alpha Project');
}

export function seedManifest(sqlite: Database, modelKey: string, chunkId: string): void {
  sqlite.prepare('INSERT INTO vector_index_manifest VALUES (?, ?, ?, ?, ?, 1, 1)').run(`${modelKey}:${chunkId}`, chunkId, `${chunkId}.md`, modelKey, 'sha256:x');
}

export function seedJob(sqlite: Database, id: string, docId: string, modelKey: string, status = 'pending'): void {
  sqlite.prepare('INSERT INTO indexing_jobs (id, doc_id, model_key, collection, status) VALUES (?, ?, ?, ?, ?)').run(id, docId, modelKey, 'c', status);
}

export function doc(id: string): VectorDocument { return { id, document: `text of ${id}`, metadata: { tenant_id: 'x' } }; }

/** A vector store that keeps its documents in memory. `canDelete: false` leaves out deleteDocuments, like a store that cannot. */
export function fakeStore(seed: Array<string | VectorDocument> = [], canDelete = true) {
  let docs = seed.map((one) => (typeof one === 'string' ? doc(one) : one));
  const deleted: string[][] = [];
  const page = (limit = 5000) => {
    const part = docs.slice(0, limit);
    return { ids: part.map((d) => d.id), documents: part.map((d) => d.document), embeddings: [], metadatas: part.map((d) => d.metadata) };
  };
  const store: Record<string, unknown> = {
    name: 'fake',
    connect: async () => {}, close: async () => {}, ensureCollection: async () => {},
    addDocuments: async (added: VectorDocument[]) => { docs.push(...added); },
    getStats: async () => ({ count: docs.length }),
    getAllMetadata: async (limit?: number) => page(limit),
    getDocumentsByIds: async (ids: string[]) => { const part = docs.filter((d) => ids.includes(d.id)); return { ids: part.map((d) => d.id), documents: part.map((d) => d.document), metadatas: part.map((d) => d.metadata) }; },
    getAllEmbeddings: async (limit?: number) => page(limit),
    listIdsByPrefix: async (prefixes: string[]) => docs.map((d) => d.id).filter((id) => prefixes.some((p) => id.startsWith(p))),
    ids: () => docs.map((d) => d.id),
    deleted,
  };
  if (canDelete) store.deleteDocuments = async (ids: string[]) => { deleted.push(ids); docs = docs.filter((d) => !ids.includes(d.id)); };
  return store as typeof store & { ids(): string[]; deleted: string[][] };
}
