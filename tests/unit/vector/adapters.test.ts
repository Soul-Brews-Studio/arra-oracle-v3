/**
 * Vector Store Adapter Integration Tests
 *
 * Tests all available adapters against the VectorStoreAdapter interface.
 * Requires: Ollama running with nomic-embed-text for sqlite-vec tests.
 * (qdrant, chroma, cloudflare-vectorize and turbovec moved to plugins: #3143.)
 */

import { describe, test, expect, afterAll } from 'bun:test';
import { createVectorStore, createVectorStoreForModel } from '@/vector/factory.ts';
import { createEmbeddingProvider, OllamaEmbeddings } from '@/vector/embeddings.ts';
import { SqliteVecAdapter } from '@/vector/adapters/sqlite-vec.ts';
import { LanceDBAdapter } from '@/vector/adapters/lancedb.ts';
import type { VectorStoreAdapter, VectorDocument } from '@/vector/types.ts';
import { Database } from 'bun:sqlite';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { DEFAULT_SAFE_VECTOR_ENGINE } from '@/config/defaults.ts';

/**
 * Probe whether the sqlite-vec (vec0) extension can be loaded.
 * Synchronous — safe for describe.skipIf().
 *
 * vec0 SQLite extension not available on deployment hosts (m5, CI).
 * Tests are permanently skipped rather than deleted so they remain
 * runnable on machines that DO have the extension installed.
 */
function isSqliteVecAvailable(): boolean {
  let db: Database | null = null;
  try {
    db = new Database(':memory:');
    // Try npm package first
    try {
      const sqliteVec = require('sqlite-vec');
      db.loadExtension(sqliteVec.getLoadablePath());
      return true;
    } catch { /* fall through */ }
    // Try system paths
    for (const p of ['vec0', '/usr/local/lib/sqlite-vec']) {
      try { db.loadExtension(p); return true; } catch { /* next */ }
    }
    return false;
  } catch {
    return false;
  } finally {
    try { db?.close(); } catch { /* ignore */ }
  }
}

const SQLITE_VEC_AVAILABLE = isSqliteVecAvailable();

const TEST_DOCS: VectorDocument[] = [
  {
    id: 'test_1',
    document: 'Nothing is deleted. Create new, do not delete. Git history is sacred.',
    metadata: { type: 'principle', source_file: 'test/resonance.md' },
  },
  {
    id: 'test_2',
    document: 'Patterns over intentions. Watch what the code actually does.',
    metadata: { type: 'principle', source_file: 'test/resonance.md' },
  },
  {
    id: 'test_3',
    document: 'External brain, not command. Mirror reality. Present options.',
    metadata: { type: 'principle', source_file: 'test/resonance.md' },
  },
  {
    id: 'test_4',
    document: 'TypeScript Hono API with SQLite FTS5 for full text search.',
    metadata: { type: 'learning', source_file: 'test/learning.md' },
  },
  {
    id: 'test_5',
    document: 'ChromaDB vector embeddings for semantic similarity search.',
    metadata: { type: 'learning', source_file: 'test/learning.md' },
  },
];

// Check if Ollama is available
async function isOllamaAvailable(): Promise<boolean> {
  try {
    const res = await fetch('http://localhost:11434/api/tags');
    return res.ok;
  } catch {
    return false;
  }
}

const OLLAMA = await isOllamaAvailable();

// ============================================================================
// Embedding Provider Tests
// ============================================================================

describe('EmbeddingProvider', () => {
  test('createEmbeddingProvider: chromadb-internal throws on embed()', async () => {
    const provider = createEmbeddingProvider('chromadb-internal');
    expect(provider.name).toBe('chromadb-internal');
    expect(provider.dimensions).toBe(384);
    await expect(provider.embed(['test'])).rejects.toThrow('internally');
  });

  test.skipIf(!OLLAMA)('createEmbeddingProvider: ollama returns vectors (needs Ollama)', async () => {
    const provider = createEmbeddingProvider('ollama');
    expect(provider.name).toBe('ollama');
    expect(provider.dimensions).toBe(768);

    const vectors = await provider.embed(['hello world', 'test embedding']);
    expect(vectors).toHaveLength(2);
    expect(vectors[0]).toHaveLength(768);
    expect(vectors[1]).toHaveLength(768);

    // Vectors should be different
    const diff = vectors[0].some((v, i) => v !== vectors[1][i]);
    expect(diff).toBe(true);
  });
});

// ============================================================================
// Factory Tests
// ============================================================================

describe('createVectorStore factory', () => {
  test('defaults to the app default engine (sqlite-vec), the same one the config layer uses', () => {
    const store = createVectorStore({ dataPath: path.join(os.tmpdir(), `oracle-test-default-${Date.now()}.db`) });
    expect(store).toBeInstanceOf(DEFAULT_SAFE_VECTOR_ENGINE === 'sqlite-vec' ? SqliteVecAdapter : LanceDBAdapter);
  });

  test('creates sqlite-vec', () => {
    const tmpDb = path.join(os.tmpdir(), `oracle-test-factory-${Date.now()}.db`);
    const store = createVectorStore({
      type: 'sqlite-vec',
      dataPath: tmpDb,
      embeddingProvider: 'ollama',
    });
    expect(store.name).toBe('sqlite-vec');
    expect(store).toBeInstanceOf(SqliteVecAdapter);
    // Cleanup
    try { fs.unlinkSync(tmpDb); } catch {}
  });

  test('respects ORACLE_VECTOR_DB env', () => {
    const orig = process.env.ORACLE_VECTOR_DB;
    process.env.ORACLE_VECTOR_DB = 'sqlite-vec';
    process.env.ORACLE_VECTOR_DB_PATH = '/tmp/oracle-test-env.db';

    const store = createVectorStore();
    expect(store.name).toBe('sqlite-vec');

    // Restore
    if (orig) process.env.ORACLE_VECTOR_DB = orig;
    else delete process.env.ORACLE_VECTOR_DB;
    delete process.env.ORACLE_VECTOR_DB_PATH;
  });

  test('creates model store from per-collection adapter config', () => {
    const store = createVectorStoreForModel({
      collection: 'oracle_test_sqlite_vec',
      model: 'bge-m3',
      adapter: 'sqlite-vec',
      dataPath: path.join(os.tmpdir(), `oracle-test-model-store-${Date.now()}.db`),
    });

    expect(store.name).toBe('sqlite-vec');
    expect(store).toBeInstanceOf(SqliteVecAdapter);
  });
});

// ============================================================================
// Adapter Interface Compliance: sqlite-vec + Ollama
// Permanently skipped when vec0 extension is not loadable.
// vec0 SQLite extension not available on deployment hosts (m5, CI).
// ============================================================================

describe.skipIf(!SQLITE_VEC_AVAILABLE || !OLLAMA)('SqliteVecAdapter + Ollama (needs vec0 and Ollama)', () => {
  let store: VectorStoreAdapter;
  let tmpDb: string;

  const setup = async () => {
    tmpDb = path.join(os.tmpdir(), `oracle-vec-test-${Date.now()}.db`);
    store = createVectorStore({
      type: 'sqlite-vec',
      dataPath: tmpDb,
      embeddingProvider: 'ollama',
    });
  };

  afterAll(async () => {
    if (store) await store.close();
    if (tmpDb) {
      try { fs.unlinkSync(tmpDb); } catch {}
    }
  });

  test('connect + ensureCollection', async () => {
    await setup();
    await store.connect();
    await store.ensureCollection();

    const info = await store.getCollectionInfo();
    expect(info.name).toBe('oracle_knowledge');
    expect(info.count).toBe(0);
  });

  test('addDocuments', async () => {
    await store.addDocuments(TEST_DOCS);

    const stats = await store.getStats();
    expect(stats.count).toBe(5);
  });

  test('query: semantic search', async () => {
    const result = await store.query('git history preservation', 3);

    expect(result.ids.length).toBeGreaterThan(0);
    expect(result.ids.length).toBeLessThanOrEqual(3);
    expect(result.documents.length).toBe(result.ids.length);
    expect(result.distances.length).toBe(result.ids.length);
    expect(result.metadatas.length).toBe(result.ids.length);

    // "Nothing is deleted" doc should rank high for git history query
    console.log('  Top result for "git history preservation":', result.ids[0]);
    expect(result.ids).toContain('test_1');
  });

  test('query: with where filter', async () => {
    const result = await store.query('search technology', 5, { type: 'learning' });

    // Should only return learning-type docs
    for (const meta of result.metadatas) {
      expect(meta.type).toBe('learning');
    }
  });

  test('queryById: nearest neighbors', async () => {
    const result = await store.queryById('test_1', 3);

    expect(result.ids.length).toBeGreaterThan(0);
    expect(result.ids.length).toBeLessThanOrEqual(3);
    // Should NOT contain the source document
    expect(result.ids).not.toContain('test_1');
  });

  test('getAllEmbeddings', async () => {
    const all = await store.getAllEmbeddings!();

    expect(all.ids).toHaveLength(5);
    expect(all.embeddings).toHaveLength(5);
    expect(all.embeddings[0]).toHaveLength(768); // nomic-embed-text dims
    expect(all.metadatas).toHaveLength(5);
  });

  test('deleteCollection + getStats returns 0', async () => {
    await store.deleteCollection();
    // Need to reconnect since tables were dropped
    await store.ensureCollection();
    const stats = await store.getStats();
    expect(stats.count).toBe(0);
  });
});

// ============================================================================
// Adapter Interface Compliance: LanceDB + Ollama
// ============================================================================

describe.skipIf(!OLLAMA)('LanceDBAdapter + Ollama (needs Ollama)', () => {
  let store: VectorStoreAdapter;
  let tmpDir: string;

  const setup = async () => {
    tmpDir = path.join(os.tmpdir(), `oracle-lance-test-${Date.now()}`);
    store = createVectorStore({
      type: 'lancedb',
      dataPath: tmpDir,
      collectionName: 'oracle_test_lance',
      embeddingProvider: 'ollama',
    });
  };

  afterAll(async () => {
    if (store) await store.close();
    if (tmpDir) {
      try { fs.rmSync(tmpDir, { recursive: true }); } catch {}
    }
  });

  test('connect + ensureCollection', async () => {
    await setup();
    await store.connect();
    await store.ensureCollection();

    const info = await store.getCollectionInfo();
    expect(info.name).toBe('oracle_test_lance');
    expect(info.count).toBe(0);
  });

  test('addDocuments', async () => {
    await store.addDocuments(TEST_DOCS);

    const stats = await store.getStats();
    expect(stats.count).toBe(5);
  });

  test('query: semantic search', async () => {
    const result = await store.query('git history preservation', 3);

    expect(result.ids.length).toBeGreaterThan(0);
    expect(result.ids.length).toBeLessThanOrEqual(3);
    expect(result.documents.length).toBe(result.ids.length);
    expect(result.distances.length).toBe(result.ids.length);

    console.log('  Top result for "git history preservation":', result.ids[0]);
    expect(result.ids).toContain('test_1');
  });

  test('query: with where filter', async () => {
    const result = await store.query('search technology', 5, { type: 'learning' });

    for (const meta of result.metadatas) {
      expect(meta.type).toBe('learning');
    }
  });

  test('queryById: nearest neighbors', async () => {
    const result = await store.queryById('test_1', 3);

    expect(result.ids.length).toBeGreaterThan(0);
    expect(result.ids.length).toBeLessThanOrEqual(3);
    expect(result.ids).not.toContain('test_1');
  });

  test('getAllEmbeddings', async () => {
    const all = await store.getAllEmbeddings!();

    expect(all.ids).toHaveLength(5);
    expect(all.embeddings).toHaveLength(5);
    expect(all.embeddings[0]).toHaveLength(768);
    expect(all.metadatas).toHaveLength(5);
  });

  test('deleteCollection + getStats returns 0', async () => {
    await store.deleteCollection();
    await store.ensureCollection();
    const stats = await store.getStats();
    expect(stats.count).toBe(0);
  });
});
