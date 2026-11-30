/**
 * #3116: the backfill sweep compares only ids + metadata.source_doc_id, so it must read the
 * sidecar through the projected `getAllMetadata` (never the vectors), and only once when the
 * sweep has nothing to write (the `after` re-plan is a second full-sidecar read).
 */
import { Database } from 'bun:sqlite';
import { afterEach, describe, expect, mock, test } from 'bun:test';
import { runEntityBackfillSweep } from '../../src/workers/entity-backfill.ts';
import { entityDocumentsFor } from '../../src/vector/entities.ts';
import type { VectorDocument } from '../../src/vector/types.ts';

const models = () => ({ nomic: { collection: 'test_docs', model: 'nomic-embed-text' } });
const env = { ORACLE_ENTITY_BACKFILL: '1' };
const dbs: Database[] = [];
afterEach(() => { while (dbs.length) dbs.pop()?.close(); });

describe('entity backfill reads the sidecar without vectors', () => {
  test('uses getAllMetadata, never getAllEmbeddings, and reads once when nothing to write', async () => {
    const sqlite = memoryDb();
    seedDoc(sqlite, 'doc-1', 'Gamma Project keeps Arra Oracle searchable', ['Gamma Project']);
    const store = fakeStore();
    const create = () => store;
    await runEntityBackfillSweep(sqlite, { env, models, createStore: create });
    store.meta.mockClear();

    const second = await runEntityBackfillSweep(sqlite, { env, models, createStore: create });

    expect(second.dryRun.entityDocsPlanned).toBe(0);
    expect(second.applied.errors).toEqual([]);
    expect(store.meta).toHaveBeenCalledTimes(1);
    expect(store.embeddings).not.toHaveBeenCalled();
  });

  test('entityDocumentsFor never returns two rows with one id (t27 / T27)', () => {
    const docs = entityDocumentsFor({ id: 'doc-1', document: 'T27 had a negative advisory outcome.', metadata: { concepts: ['t27'] } });
    const ids = docs.map((d) => d.id);
    expect(ids).toContain('doc-1:entity:t27');
    expect(new Set(ids).size).toBe(ids.length);
  });
});

function fakeStore() {
  let docs: VectorDocument[] = [];
  const store = {
    connect: mock(async () => {}), ensureCollection: mock(async () => {}), close: mock(async () => {}),
    deleteDocuments: mock(async (ids: string[]) => { docs = docs.filter((d) => !ids.includes(d.id)); }),
    addDocuments: mock(async (added: VectorDocument[]) => { docs.push(...added); }),
    meta: mock(async () => ({ ids: docs.map((d) => d.id), metadatas: docs.map((d) => d.metadata) })),
    embeddings: mock(async () => { throw new Error('vectors must not be read'); }),
    getAllMetadata(limit?: number) { return store.meta(limit); },
    getAllEmbeddings(_limit?: number): Promise<never> { return store.embeddings(); },
  };
  return store;
}

function memoryDb(): Database {
  const sqlite = new Database(':memory:');
  sqlite.exec(`
    CREATE TABLE oracle_documents (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, type TEXT NOT NULL,
      source_file TEXT NOT NULL, concepts TEXT NOT NULL, created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL, indexed_at INTEGER NOT NULL, project TEXT);
    CREATE VIRTUAL TABLE oracle_fts USING fts5(id UNINDEXED, content, concepts);
    CREATE TABLE oracle_document_content (id TEXT PRIMARY KEY NOT NULL, content TEXT NOT NULL);
    CREATE TABLE oracle_entity_links (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, document_id TEXT NOT NULL,
      entity TEXT NOT NULL, entity_key TEXT NOT NULL, weight INTEGER NOT NULL,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
  `);
  dbs.push(sqlite);
  return sqlite;
}

function seedDoc(sqlite: Database, id: string, content: string, concepts: string[]) {
  const now = Date.now();
  sqlite.prepare(`INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, project)
    VALUES (?, 'default', 'learning', ?, ?, ?, ?, ?, NULL)`).run(id, `ψ/memory/${id}.md`, JSON.stringify(concepts), now, now, now);
  sqlite.prepare('INSERT INTO oracle_fts(id, content, concepts) VALUES (?, ?, ?)').run(id, content, concepts.join(' '));
}
