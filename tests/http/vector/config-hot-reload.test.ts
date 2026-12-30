import { afterAll, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApiVersionedFetch } from '@/middleware/api-version.ts';
import { closeCachedVectorStores, getVectorStoreByModel } from '@/vector/factory.ts';

const savedEnv = {
  dataDir: process.env.ORACLE_DATA_DIR,
  healthTimeout: process.env.ORACLE_VECTOR_HEALTH_TIMEOUT,
};
const root = mkdtempSync(join(tmpdir(), 'vector-config-hot-reload-'));
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_VECTOR_HEALTH_TIMEOUT = '500';

const { registerVectorEngine } = await import('@/vector/engine-registry.ts');
// a registered engine whose count tells which model its store was built with
registerVectorEngine({ name: 'harness', create: ({ config }) => {
  const count = config.embeddingModel === 'phase1-model' ? 11 : 22;
  return { name: 'harness', connect: async () => {}, close: async () => {}, ensureCollection: async () => {}, deleteCollection: async () => {},
    query: async () => ({ ids: [], documents: [], distances: [], metadatas: [] }),
    getStats: async () => ({ count }), getCollectionInfo: async () => ({ count, name: 'harness' }), getAllEmbeddings: async () => ({ ids: [], embeddings: [], metadatas: [] }) } as never;
} });
const vectorConfig = await import('@/vector/config.ts');
const { vectorConfigRoutes } = await import('./_clusters.ts');
const { default: vectorDocumentsRoute } = await import('@/routes/vector/documents.ts');
const app = new Elysia()
  .use(vectorDocumentsRoute)
  .use(vectorConfigRoutes());
const versionedFetch = createApiVersionedFetch((request) => app.handle(request));

function seedConfig() {
  const config = vectorConfig.generateDefaultConfig();
  config.dataPath = join(root, 'lancedb');
  config.collections = {
    phase1: {
      collection: 'phase1_collection',
      model: 'phase1-model',
      provider: 'none',
      adapter: 'harness',
      primary: true,
    },
  };
  vectorConfig.writeVectorConfig(config, vectorConfig.configPath(root));
  return config;
}

async function json(path: string, init: RequestInit = {}) {
  const res = await versionedFetch(new Request(`http://local${path}`, init));
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

afterAll(async () => {
  await closeCachedVectorStores();
  if (savedEnv.dataDir === undefined) delete process.env.ORACLE_DATA_DIR;
  else process.env.ORACLE_DATA_DIR = savedEnv.dataDir;
  if (savedEnv.healthTimeout === undefined) delete process.env.ORACLE_VECTOR_HEALTH_TIMEOUT;
  else process.env.ORACLE_VECTOR_HEALTH_TIMEOUT = savedEnv.healthTimeout;
  rmSync(root, { recursive: true, force: true });
});

test('PATCH /api/v1/vector/config hot-reloads a running adapter with new config', async () => {
  const config = seedConfig();

  const before = await json('/api/v1/vector/documents?collection=phase1&limit=1');
  expect(before.status).toBe(200);
  expect(before.body.total).toBe(11);
  const cachedBefore = getVectorStoreByModel('phase1');
  const originalClose = cachedBefore.close.bind(cachedBefore);
  let closed = 0;
  cachedBefore.close = async () => {
    closed += 1;
    await originalClose();
  };

  const nextCollections = {
    ...config.collections,
    phase1: {
      ...config.collections.phase1,
      collection: 'phase1_reloaded',
      model: 'phase1-reloaded-model',
    },
  };
  const patch = await json('/api/v1/vector/config', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ collections: nextCollections }),
  });

  expect(patch.status).toBe(200);
  expect(patch.body).toMatchObject({ success: true, reloaded: true });
  expect(patch.body.config.collections.phase1).toMatchObject({
    collection: 'phase1_reloaded',
    model: 'phase1-reloaded-model',
  });
  expect(closed).toBe(1);

  const after = await json('/api/v1/vector/documents?collection=phase1&limit=1');
  expect(after.status).toBe(200);
  expect(after.body.total).toBe(22);
});
