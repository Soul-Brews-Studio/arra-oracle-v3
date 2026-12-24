/**
 * #3172: the default embedding model is the `primary: true` collection of vector-server.json, not the literal `bge-m3`.
 * Each test writes a temp config, flips `primary`, and checks that a model-less call follows. They go red if a default
 * goes back to the literal: bge-m3 stays configured in every case, so only a real read of `primary` passes.
 */
import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { generateDefaultConfig, writeVectorConfig, configPath } from '@/vector/config.ts';
import { getVectorStoreConfigByModel, getEmbeddingModels } from '@/vector/factory.ts';
import { OracleMCPServer } from '@/mcp/server.ts';
import { clearEmbedderRuntimeStatusForTests } from '@/vector/embedder-config.ts';
import vectorSearchRoute from '@/routes/vector/search.ts';
import { vectorSearch } from '@/tools/search/vector.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { allToolGroups } from '@tests/mcp/support/server.ts';

let dir = '';
const saved = { dir: process.env.ORACLE_DATA_DIR, http: process.env.ORACLE_HTTP_URL };

function setPrimary(primary: string) {
  const cfg = generateDefaultConfig();
  const base = cfg.collections['bge-m3'];
  cfg.collections['gemma-ane'] = { ...base, collection: 'oracle_knowledge_gemma_ane', model: 'gemma-ane' };
  for (const [key, col] of Object.entries(cfg.collections)) col.primary = key === primary;
  writeVectorConfig(cfg, configPath(dir));
}

beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'arra-primary-')); process.env.ORACLE_DATA_DIR = dir; });
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  if (saved.dir === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = saved.dir;
  if (saved.http === undefined) delete process.env.ORACLE_HTTP_URL; else process.env.ORACLE_HTTP_URL = saved.http;
  setHostVectorBackend(null);
  clearEmbedderRuntimeStatusForTests();
});

const empty = { ids: [], documents: [], distances: [], metadatas: [] };

describe('the default model follows the primary collection', () => {
  test('factory: a model-less store config is the primary collection', () => {
    setPrimary('gemma-ane');
    expect(getVectorStoreConfigByModel().collectionName).toBe('oracle_knowledge_gemma_ane');
    setPrimary('bge-m3');
    expect(getVectorStoreConfigByModel().collectionName).toBe('oracle_knowledge_bge_m3');
  });

  test('(a) GET /api/vector/search with no collection searches the primary', async () => {
    const requested: string[] = [];
    const store = { connect: mock(async () => {}), ensureCollection: mock(async () => {}), query: mock(async () => empty), close: mock(async () => {}) };
    const app = new Elysia().use(vectorSearchRoute.with({
      getModels: getEmbeddingModels, getStore: (collection) => { requested.push(collection ?? ''); return store; }, boostResults: (_db, hits) => hits,
    }));
    for (const primary of ['gemma-ane', 'bge-m3', 'gemma-ane']) {
      setPrimary(primary);
      requested.length = 0;
      const res = await app.handle(new Request('http://local/api/vector/search?q=oracle'));
      expect(res.status).toBe(200);
      expect(requested).toEqual([primary]);
    }
  });

  test('(b) MCP: the embedded server builds its store from the primary preset, and a model-less hit names it', async () => {
    process.env.ORACLE_HTTP_URL = '';
    setPrimary('gemma-ane');
    const built: string[] = [];
    const server = new OracleMCPServer({ toolGroups: allToolGroups, embeddedDeps: {
      createVectorStoreForModel: (preset) => { built.push(preset.collection); return { name: 'fake', getStats: async () => ({ count: 0 }), close: async () => {} } as any; },
      getEmbeddingModels,
      createDatabase: () => ({ sqlite: { close: () => {} } as any, db: {} as any }),
      probeEmbedder: async () => ({ status: 'connected', provider: 'ollama', source: 'auto-default', explicit: false }),
    } });
    try { await (server as any).embeddedReady; } finally { await server.cleanup(); }
    expect(built).toEqual(['oracle_knowledge_gemma_ane']);

    const store = { query: async () => ({ ids: ['d1'], documents: ['text'], distances: [0.1], metadatas: [{ type: 'learning' }] }) };
    // A tool context has a database: a hit with no tenant is checked against it (#3313); d1 is no other tenant's note.
    const ctx = { vectorStore: store, sqlite: { prepare: () => ({ all: () => [] }) } } as any;
    const hit = await vectorSearch(ctx, 'q', 'all', 5, undefined);
    expect(hit[0].model).toBe('gemma-ane');
    setPrimary('bge-m3');
    expect((await vectorSearch(ctx, 'q', 'all', 5, undefined))[0].model).toBe('bge-m3');
  });

  test('(c) plugin SDK host.vector: search and embed with no model use the primary', async () => {
    const calls: string[] = [];
    setHostVectorBackend({
      models: getEmbeddingModels as never,
      store: async (key) => ({ query: async () => { calls.push(`query:${key}`); return empty; }, addDocuments: async () => {} }),
      embedder: (key) => ({ embed: async (texts) => { calls.push(`embed:${key}`); return texts.map(() => [1]); } }),
    });
    const vector = createHostVector('p', false);
    for (const primary of ['gemma-ane', 'bge-m3']) {
      setPrimary(primary);
      calls.length = 0;
      await vector.search('hello');
      await vector.embed(['hello']);
      expect(calls).toEqual([`query:${primary}`, `embed:${primary}`]);
    }
  });
});
