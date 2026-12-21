/** Shared setup for the vector index rebuild tests: a db file with documents in several spaces, a fake store, runIndexJob. */
import { Database } from 'bun:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { VectorDocument, VectorStoreAdapter } from '@/vector/types.ts';

const root = mkdtempSync(path.join(tmpdir(), 'arra-index-rebuild-'));
process.env.ORACLE_DB_PATH = path.join(root, 'oracle.db');
process.env.VECTOR_INDEX_SOURCE = 'sqlite';

const sqlite = new Database(process.env.ORACLE_DB_PATH);
sqlite.exec(`
  CREATE TABLE oracle_documents (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, type TEXT NOT NULL, source_file TEXT NOT NULL,
    concepts TEXT NOT NULL, project TEXT, created_at INTEGER NOT NULL);
  CREATE VIRTUAL TABLE oracle_fts USING fts5(id UNINDEXED, content, concepts);
  CREATE TABLE oracle_document_content (id TEXT PRIMARY KEY NOT NULL, content TEXT NOT NULL);
`);

export function seed(id: string, tenant: string) {
  sqlite.prepare("INSERT INTO oracle_documents VALUES (?, ?, 'learning', ?, '[]', NULL, 1)").run(id, tenant, `${id}.md`);
  sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, `note ${id}`, '');
}

export const { localVectorOperations } = await import('@/server/vector-operations.ts');
export const { runIndexJob, indexer } = await import('@/routes/vector/indexer-job.ts');

export interface Spy { docs: VectorDocument[]; calls: string[]; store: VectorStoreAdapter }

export function spyStore(initial: VectorDocument[], withDelete = true): Spy {
  const docs = [...initial];
  const calls: string[] = [];
  const store = {
    name: 'spy', connect: async () => {}, close: async () => {}, ensureCollection: async () => {},
    deleteCollection: async () => { calls.push('deleteCollection'); docs.splice(0); },
    addDocuments: async (batch: VectorDocument[]) => { docs.push(...batch); },
    query: async () => ({ ids: [], documents: [], distances: [], metadatas: [] }),
    queryById: async () => ({ ids: [], documents: [], distances: [], metadatas: [] }),
    getStats: async () => ({ count: docs.length }),
    getCollectionInfo: async () => ({ count: docs.length, name: 'spy' }),
    ...(withDelete ? { deleteDocuments: async (ids: string[]) => { calls.push('deleteDocuments'); for (const id of ids) { const i = docs.findIndex((d) => d.id === id); if (i >= 0) docs.splice(i, 1); } } } : {}),
  } as unknown as VectorStoreAdapter;
  return { docs, calls, store };
}

export async function runWith(spy: Spy) {
  const original = localVectorOperations.createStoreForModel;
  localVectorOperations.createStoreForModel = () => ({ store: spy.store, config: {} as any });
  indexer.stopRequestedJobId = null;
  indexer.job = { jobId: 'j', model: 'nomic', status: 'indexing', current: 0, total: 0, startedAt: Date.now() };
  try { await runIndexJob('j', { source: 'sqlite' }, ['nomic'], 10); } finally { localVectorOperations.createStoreForModel = original; }
  return indexer.job;
}

export const vec = (id: string, tenant: string): VectorDocument => ({ id, document: `old ${id}`, metadata: { tenant_id: tenant } });
export const cleanup = () => { sqlite.close(); rmSync(root, { recursive: true, force: true }); delete process.env.VECTOR_INDEX_SOURCE; };
