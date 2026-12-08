/**
 * SAFETY (#3143 phase B): a vector-server.json that uses only lancedb and sqlite-vec, the shape of the live config (four collections, every one
 * lancedb, `storage.default` sqlite-vec), loads and builds its stores with NONE of the four engine plugins installed and nothing registered.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Elysia } from 'elysia';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-live-config-'));
const saved = { dir: process.env.ORACLE_DATA_DIR, db: process.env.ORACLE_VECTOR_DB };
process.env.ORACLE_DATA_DIR = root;
delete process.env.ORACLE_VECTOR_DB;

const lance = (name: string, extra: Record<string, unknown> = {}) => ({
  collection: `oracle_${name}`, model: name, provider: 'ollama', adapter: 'lancedb', dataPath: path.join(root, 'lancedb'), ...extra,
});
const LIVE_SHAPE = {
  version: '1.0', enabled: true, host: '127.0.0.1', port: 8081, dataPath: path.join(root, 'lancedb'), embeddingEndpoint: '',
  storage: { default: 'sqlite-vec', services: { 'sqlite-vec': { type: 'builtin' } } },
  collections: {
    'bge-m3': lance('bge_m3', { primary: true, enabled: true }),
    nomic: lance('nomic', { enabled: false }),
    qwen3: lance('qwen3', { enabled: false }),
    'gemma-ane': lance('gemma_ane', { enabled: true }),
  },
};

const { configPath, loadVectorConfig } = await import('@/vector/config.ts');
const { getEmbeddingModels, createVectorStoreForModel, closeCachedVectorStores } = await import('@/vector/factory.ts');
const { listVectorEngines } = await import('@/vector/engine-registry.ts');

beforeAll(() => { fs.writeFileSync(configPath(root), JSON.stringify(LIVE_SHAPE, null, 2)); });
afterAll(async () => {
  await closeCachedVectorStores();
  fs.rmSync(root, { recursive: true, force: true });
  if (saved.dir === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = saved.dir;
  if (saved.db !== undefined) process.env.ORACLE_VECTOR_DB = saved.db;
});

describe('a lancedb / sqlite-vec config with no engine plugin installed', () => {
  test('nothing is registered', () => { expect(listVectorEngines()).toEqual([]); });

  test('the file loads and every collection keeps its adapter', () => {
    const cfg = loadVectorConfig(configPath(root));
    expect(Object.keys(cfg?.collections ?? {})).toEqual(['bge-m3', 'nomic', 'qwen3', 'gemma-ane']);
    expect(Object.values(cfg?.collections ?? {}).map((c) => c.adapter)).toEqual(['lancedb', 'lancedb', 'lancedb', 'lancedb']);
    expect(getEmbeddingModels()['bge-m3']).toMatchObject({ adapter: 'lancedb', collection: 'oracle_bge_m3' });
  });

  test('a store is built for every collection, all lancedb, none asking for a plugin', () => {
    for (const [key, preset] of Object.entries(getEmbeddingModels())) {
      const store = createVectorStoreForModel(preset);
      expect(store.name, key).toBe('lancedb');
    }
  });

  test('sqlite-vec (the storage default) builds too', () => {
    const store = createVectorStoreForModel({ collection: 'oracle_sv', model: 'bge-m3', adapter: 'sqlite-vec', dataPath: path.join(root, 'v.db') });
    expect(store.name).toBe('sqlite-vec');
  });

  test('GET /api/vector/config answers with the config as it is', async () => {
    const { default: routes } = await import('@/routes/vector/routes.gen.ts');
    const res = await new Elysia().use(routes).handle(new Request('http://local/api/vector/config'));
    expect(res.status).toBe(200);
    const body = await res.json() as { engine: string; config: { collections: Record<string, { adapter: string }> } };
    expect(body.engine).toBe('lancedb');
    expect(Object.values(body.config.collections).every((c) => c.adapter === 'lancedb')).toBe(true);
  });

  test('the sidecar builds its store from the same environment', async () => {
    const { createVectorProxyServer } = await import('@/vector/proxy-server.ts');
    process.env.ORACLE_VECTOR_DB = 'lancedb';
    try { expect(() => createVectorProxyServer({ collectionName: 'oracle_bge_m3' })).not.toThrow(); }
    finally { delete process.env.ORACLE_VECTOR_DB; }
  });
});
