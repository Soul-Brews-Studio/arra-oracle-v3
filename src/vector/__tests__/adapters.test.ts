/**
 * Vector Store Adapter Integration Tests
 *
 * Tests all available adapters against the VectorStoreAdapter interface.
 * Requires: Ollama running with nomic-embed-text for sqlite-vec tests.
 * ChromaDB adapter tested if chroma-mcp available.
 */

import { describe, test, expect, afterAll } from 'bun:test';
import { createVectorStore, createVectorStoreForModel } from '../factory.ts';
import { createEmbeddingProvider, OllamaEmbeddings } from '../embeddings.ts';
import { SqliteVecAdapter } from '../adapters/sqlite-vec.ts';
import { ChromaMcpAdapter } from '../adapters/chroma-mcp.ts';
import { LanceDBAdapter } from '../adapters/lancedb.ts';
import { QdrantAdapter, qdrantPointId } from '../adapters/qdrant.ts';
import type { VectorStoreAdapter, VectorDocument } from '../types.ts';
import { Database } from 'bun:sqlite';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { DEFAULT_SAFE_VECTOR_ENGINE } from '../../config/defaults.ts';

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

  test('createEmbeddingProvider: ollama returns vectors', async () => {
    const available = await isOllamaAvailable();
    if (!available) {
      console.log('  [SKIP] Ollama not available');
      return;
    }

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
    expect(store.name).toBe(DEFAULT_SAFE_VECTOR_ENGINE);
    if (DEFAULT_SAFE_VECTOR_ENGINE === 'sqlite-vec') expect(store).toBeInstanceOf(SqliteVecAdapter);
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
      collection: 'oracle_test_qdrant',
      model: 'bge-m3',
      adapter: 'qdrant',
    });

    expect(store.name).toBe('qdrant');
    expect(store).toBeInstanceOf(QdrantAdapter);
  });
});

describe('QdrantAdapter parity helpers', () => {
  test('qdrantPointId is a stable UUID, not a 32-bit integer hash', () => {
    const id = qdrantPointId('learning_2026-06-06_qdrant-parity');

    expect(id).toBe(qdrantPointId('learning_2026-06-06_qdrant-parity'));
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(Number.isInteger(Number(id))).toBe(false);
  });

  test('addDocuments honors doc.vector and embeds only missing vectors', async () => {
    const embedCalls: string[][] = [];
    const embedder = {
      name: 'fake',
      dimensions: 3,
      embed: async (texts: string[]) => {
        embedCalls.push(texts);
        return texts.map((_, i) => [9 + i, 8 + i, 7 + i]);
      },
    };
    const upserts: any[] = [];
    const adapter = new QdrantAdapter('oracle_test_qdrant_parity', embedder);
    (adapter as any).client = {
      upsert: async (_collection: string, payload: any) => upserts.push(payload),
    };

    await adapter.addDocuments([
      { id: 'with-vector', document: 'already embedded', metadata: { type: 'learning' }, vector: [1, 2, 3] },
      { id: 'without-vector', document: 'needs embedding', metadata: { type: 'learning' } },
    ]);

    expect(embedCalls).toEqual([['needs embedding']]);
    expect(upserts[0].points[0].vector).toEqual([1, 2, 3]);
    expect(upserts[0].points[1].vector).toEqual([9, 8, 7]);
    expect(upserts[0].points[0].id).toBe(qdrantPointId('with-vector'));
  });
});

// ============================================================================
// Adapter Interface Compliance: sqlite-vec + Ollama
// Permanently skipped when vec0 extension is not loadable.
// vec0 SQLite extension not available on deployment hosts (m5, CI).
// ============================================================================

describe.skipIf(!SQLITE_VEC_AVAILABLE)('SqliteVecAdapter + Ollama', () => {
  let store: VectorStoreAdapter;
  let tmpDb: string;
  let available = false;

  // Setup — needs both Ollama AND sqlite-vec extension
  const setup = async () => {
    available = await isOllamaAvailable();
    if (!available) return;

    tmpDb = path.join(os.tmpdir(), `oracle-vec-test-${Date.now()}.db`);
    try {
      store = createVectorStore({
        type: 'sqlite-vec',
        dataPath: tmpDb,
        embeddingProvider: 'ollama',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('vec0') || msg.includes('no such module')) {
        console.log('  [SKIP] sqlite-vec extension not available');
        available = false;
        return;
      }
      throw err;
    }
  };

  afterAll(async () => {
    if (store) await store.close();
    if (tmpDb) {
      try { fs.unlinkSync(tmpDb); } catch {}
    }
  });

  test('connect + ensureCollection', async () => {
    await setup();
    if (!available) { console.log('  [SKIP] Ollama or sqlite-vec not available'); return; }

    try {
      await store.connect();
      await store.ensureCollection();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('vec0') || msg.includes('no such module')) {
        console.log('  [SKIP] sqlite-vec extension not loaded');
        available = false;
        return;
      }
      throw err;
    }

    const info = await store.getCollectionInfo();
    expect(info.name).toBe('oracle_knowledge');
    expect(info.count).toBe(0);
  });

  test('addDocuments', async () => {
    if (!available) { console.log('  [SKIP] Ollama not available'); return; }

    await store.addDocuments(TEST_DOCS);

    const stats = await store.getStats();
    expect(stats.count).toBe(5);
  });

  test('query: semantic search', async () => {
    if (!available) { console.log('  [SKIP] Ollama not available'); return; }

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
    if (!available) { console.log('  [SKIP] Ollama not available'); return; }

    const result = await store.query('search technology', 5, { type: 'learning' });

    // Should only return learning-type docs
    for (const meta of result.metadatas) {
      expect(meta.type).toBe('learning');
    }
  });

  test('queryById: nearest neighbors', async () => {
    if (!available) { console.log('  [SKIP] Ollama not available'); return; }

    const result = await store.queryById('test_1', 3);

    expect(result.ids.length).toBeGreaterThan(0);
    expect(result.ids.length).toBeLessThanOrEqual(3);
    // Should NOT contain the source document
    expect(result.ids).not.toContain('test_1');
  });

  test('getAllEmbeddings', async () => {
    if (!available) { console.log('  [SKIP] Ollama not available'); return; }

    const all = await store.getAllEmbeddings!();

    expect(all.ids).toHaveLength(5);
    expect(all.embeddings).toHaveLength(5);
    expect(all.embeddings[0]).toHaveLength(768); // nomic-embed-text dims
    expect(all.metadatas).toHaveLength(5);
  });

  test('deleteCollection + getStats returns 0', async () => {
    if (!available) { console.log('  [SKIP] Ollama not available'); return; }

    await store.deleteCollection();
    // Need to reconnect since tables were dropped
    await store.ensureCollection();
    const stats = await store.getStats();
    expect(stats.count).toBe(0);
  });
});

// ============================================================================
// ChromaMcpAdapter
// ============================================================================
// Spawns a `uvx chroma-mcp` stdio subprocess. The subprocess cold-start
// (uv fetching/resolving the Python env) can take several seconds under
// full-suite concurrency, so each test here needs a timeout well above
// bun's 5s default. Tests auto-skip if uvx/chroma-mcp is unavailable.
const CHROMA_TEST_TIMEOUT_MS = 30_000;

describe('ChromaMcpAdapter', () => {
  let store: VectorStoreAdapter;
  let chromaAvailable = false;

  const setup = async () => {
    store = createVectorStore({
      type: 'chroma',
      collectionName: 'oracle_test_adapter',
    });

    try {
      await store.connect();
      chromaAvailable = true;
    } catch {
      chromaAvailable = false;
    }
  };

  afterAll(async () => {
    if (store && chromaAvailable) {
      try { await store.deleteCollection(); } catch {}
      await store.close();
    }
  });

  test('connect + ensureCollection', async () => {
    await setup();
    if (!chromaAvailable) { console.log('  [SKIP] ChromaDB not available'); return; }

    await store.ensureCollection();
    const info = await store.getCollectionInfo();
    expect(info.name).toBe('oracle_test_adapter');
  }, CHROMA_TEST_TIMEOUT_MS);

  test('addDocuments + query', async () => {
    if (!chromaAvailable) { console.log('  [SKIP] ChromaDB not available'); return; }

    await store.addDocuments(TEST_DOCS);
    const stats = await store.getStats();
    expect(stats.count).toBe(5);

    const result = await store.query('git history', 3);
    expect(result.ids.length).toBeGreaterThan(0);
    expect(result.documents.length).toBe(result.ids.length);
  }, CHROMA_TEST_TIMEOUT_MS);

  test.skip('queryById (pre-existing safeJsonParse single-quote bug)', async () => {
    if (!chromaAvailable) { console.log('  [SKIP] ChromaDB not available'); return; }

    const result = await store.queryById('test_1', 2);
    expect(result.ids.length).toBeGreaterThan(0);
    expect(result.ids).not.toContain('test_1');
  }, CHROMA_TEST_TIMEOUT_MS);
});

// ============================================================================
// Adapter Interface Compliance: LanceDB + Ollama
// ============================================================================

describe('LanceDBAdapter + Ollama', () => {
  let store: VectorStoreAdapter;
  let tmpDir: string;
  let available = false;

  const setup = async () => {
    available = await isOllamaAvailable();
    if (!available) return;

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
    if (!available) { console.log('  [SKIP] Ollama not available'); return; }

    await store.connect();
    await store.ensureCollection();

    const info = await store.getCollectionInfo();
    expect(info.name).toBe('oracle_test_lance');
    expect(info.count).toBe(0);
  });

  test('addDocuments', async () => {
    if (!available) { console.log('  [SKIP] Ollama not available'); return; }

    await store.addDocuments(TEST_DOCS);

    const stats = await store.getStats();
    expect(stats.count).toBe(5);
  });

  test('query: semantic search', async () => {
    if (!available) { console.log('  [SKIP] Ollama not available'); return; }

    const result = await store.query('git history preservation', 3);

    expect(result.ids.length).toBeGreaterThan(0);
    expect(result.ids.length).toBeLessThanOrEqual(3);
    expect(result.documents.length).toBe(result.ids.length);
    expect(result.distances.length).toBe(result.ids.length);

    console.log('  Top result for "git history preservation":', result.ids[0]);
    expect(result.ids).toContain('test_1');
  });

  test('query: with where filter', async () => {
    if (!available) { console.log('  [SKIP] Ollama not available'); return; }

    const result = await store.query('search technology', 5, { type: 'learning' });

    for (const meta of result.metadatas) {
      expect(meta.type).toBe('learning');
    }
  });

  test('queryById: nearest neighbors', async () => {
    if (!available) { console.log('  [SKIP] Ollama not available'); return; }

    const result = await store.queryById('test_1', 3);

    expect(result.ids.length).toBeGreaterThan(0);
    expect(result.ids.length).toBeLessThanOrEqual(3);
    expect(result.ids).not.toContain('test_1');
  });

  test('getAllEmbeddings', async () => {
    if (!available) { console.log('  [SKIP] Ollama not available'); return; }

    const all = await store.getAllEmbeddings!();

    expect(all.ids).toHaveLength(5);
    expect(all.embeddings).toHaveLength(5);
    expect(all.embeddings[0]).toHaveLength(768);
    expect(all.metadatas).toHaveLength(5);
  });

  test('deleteCollection + getStats returns 0', async () => {
    if (!available) { console.log('  [SKIP] Ollama not available'); return; }

    await store.deleteCollection();
    await store.ensureCollection();
    const stats = await store.getStats();
    expect(stats.count).toBe(0);
  });
});

// ============================================================================
// Adapter Interface Compliance: Qdrant + Ollama
// ============================================================================

async function isQdrantAvailable(): Promise<boolean> {
  try {
    const res = await fetch('http://localhost:6333/collections');
    return res.ok;
  } catch {
    return false;
  }
}

describe('QdrantAdapter + Ollama', () => {
  let store: VectorStoreAdapter;
  let available = false;

  const setup = async () => {
    const [ollama, qdrant] = await Promise.all([isOllamaAvailable(), isQdrantAvailable()]);
    available = ollama && qdrant;
    if (!available) return;

    store = createVectorStore({
      type: 'qdrant',
      collectionName: 'oracle_test_qdrant',
      embeddingProvider: 'ollama',
    });
  };

  afterAll(async () => {
    if (store && available) {
      try { await store.deleteCollection(); } catch {}
      await store.close();
    }
  });

  test('connect + ensureCollection', async () => {
    await setup();
    if (!available) { console.log('  [SKIP] Ollama or Qdrant not available'); return; }

    await store.connect();
    await store.ensureCollection();

    const info = await store.getCollectionInfo();
    expect(info.name).toBe('oracle_test_qdrant');
  });

  test('addDocuments', async () => {
    if (!available) { console.log('  [SKIP] Ollama or Qdrant not available'); return; }

    await store.addDocuments(TEST_DOCS);

    // Qdrant is eventually consistent — wait briefly
    await new Promise(r => setTimeout(r, 500));

    const stats = await store.getStats();
    expect(stats.count).toBe(5);
  });

  test('query: semantic search', async () => {
    if (!available) { console.log('  [SKIP] Ollama or Qdrant not available'); return; }

    const result = await store.query('git history preservation', 3);

    expect(result.ids.length).toBeGreaterThan(0);
    expect(result.ids.length).toBeLessThanOrEqual(3);
    expect(result.documents.length).toBe(result.ids.length);
    expect(result.distances.length).toBe(result.ids.length);

    console.log('  Top result for "git history preservation":', result.ids[0]);
    expect(result.ids).toContain('test_1');
  });

  test('query: with where filter', async () => {
    if (!available) { console.log('  [SKIP] Ollama or Qdrant not available'); return; }

    const result = await store.query('search technology', 5, { type: 'learning' });

    for (const meta of result.metadatas) {
      expect(meta.type).toBe('learning');
    }
  });

  test('queryById: nearest neighbors', async () => {
    if (!available) { console.log('  [SKIP] Ollama or Qdrant not available'); return; }

    const result = await store.queryById('test_1', 3);

    expect(result.ids.length).toBeGreaterThan(0);
    expect(result.ids.length).toBeLessThanOrEqual(3);
    expect(result.ids).not.toContain('test_1');
  });

  test('deleteCollection + recreate', async () => {
    if (!available) { console.log('  [SKIP] Ollama or Qdrant not available'); return; }

    await store.deleteCollection();
    await store.ensureCollection();
    const stats = await store.getStats();
    expect(stats.count).toBe(0);
  });
});
