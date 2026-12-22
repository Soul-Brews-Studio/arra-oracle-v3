import { afterAll, describe, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-vector-config-route-'));
const originalDataDir = process.env.ORACLE_DATA_DIR;
process.env.ORACLE_DATA_DIR = path.join(tmpRoot, 'data');

const { default: vectorRoutes } = await import('@/routes/vector/routes.gen.ts');
const { configPath } = await import('@/vector/config.ts');
const { getEmbeddingModels, getVectorStoreConfigByModel } = await import('@/vector/factory.ts');

const { registerVectorEngine, unregisterVectorEngine } = await import('@/vector/engine-registry.ts');
registerVectorEngine({ name: 'qdrant', plugin: 'arra-vector-qdrant', create: () => ({ name: 'qdrant', connect: async () => { throw new Error('no qdrant in this test'); }, close: async () => {}, ensureCollection: async () => {}, deleteCollection: async () => {} }) as never }); // as the plugin's `vectorEngines` does once it is installed (#3143)

const app = new Elysia().use(vectorRoutes);

describe('/api/vector/config', () => {
  test('GET uses default-safe sqlite-vec defaults when no config file exists', async () => {
    const res = await app.handle(new Request('http://localhost/api/vector/config'));
    const body = await res.json() as any;

    expect(res.status).toBe(200);
    expect(body.source).toBe('defaults');
    expect(body.engine).toBe('sqlite-vec');
    expect(body.enabled).toBe(false);
    expect(body.resolution).toMatchObject({
      engine: 'sqlite-vec',
      source: 'first-run-default',
      providerPrompt: false,
      wizard: 'optional',
    });
    expect(body.state).toMatchObject({ enabled: false, ready: false, reason: 'vector section disabled' });
    expect(body.config.collections['bge-m3']).toMatchObject({
      adapter: 'sqlite-vec',
      model: 'bge-m3',
      primary: true,
    });
    expect(fs.existsSync(configPath())).toBe(false);
  });

  test('PATCH refuses the retired remote service fields', async () => {
    for (const field of ['vectorProxyUrl', 'proxy']) {
      const res = await app.handle(new Request('http://localhost/api/vector/config', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ [field]: field === 'proxy' ? [] : 'https://vectors.example.test' }),
      }));
      expect(res.status).toBe(422);
      expect(await res.json()).toEqual({ error: `Unknown vector config patch field: ${field}` });
    }
  });

  test('PATCH switches local engine and adds selectable embedding model collection', async () => {
    const res = await app.handle(new Request('http://localhost/api/vector/config', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        enabled: true,
        engine: 'sqlite-vec',
        collections: {
          fast: {
            adapter: 'qdrant',
            collection: 'oracle_fast_nomic',
            model: 'nomic-embed-text',
            provider: 'ollama',
          },
        },
      }),
    }));
    const body = await res.json() as any;

    expect(res.status).toBe(200);
    expect(body.source).toBe('file');
    expect(body.engine).toBe('sqlite-vec');
    expect(body.enabled).toBe(true);
    expect(body.state.enabled).toBe(true);
    expect(body.state.ready).toBe(false);
    expect(body.state.recommendedAction).toBe('POST /api/vector/index/start');
    expect(body.config.collections['bge-m3'].adapter).toBe('sqlite-vec');
    expect(body.config.collections.fast).toMatchObject({
      adapter: 'qdrant',
      collection: 'oracle_fast_nomic',
      model: 'nomic-embed-text',
      provider: 'ollama',
    });
    expect(fs.existsSync(configPath())).toBe(true);

    expect(getEmbeddingModels().fast).toMatchObject({
      adapter: 'qdrant',
      model: 'nomic-embed-text',
      collection: 'oracle_fast_nomic',
    });
    expect(getVectorStoreConfigByModel('fast')).toMatchObject({
      type: 'qdrant',
      embeddingModel: 'nomic-embed-text',
      collectionName: 'oracle_fast_nomic',
    });
  });
});

afterAll(() => {
  unregisterVectorEngine('qdrant');
  fs.rmSync(tmpRoot, { recursive: true, force: true });
  if (originalDataDir !== undefined) process.env.ORACLE_DATA_DIR = originalDataDir;
  else delete process.env.ORACLE_DATA_DIR;
});
