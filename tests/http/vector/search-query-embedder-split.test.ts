/**
 * #3178: documents embed through one service (a far box), queries through another serving the same model (a near box).
 * With the document service DOWN, GET /api/vector/search?model=<collection> still answers: the query is embedded by the
 * query service and matched against the vectors the document service wrote earlier.
 */
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { fakeEmbedder } from '@tests/helpers/fake-embedder.ts';

const saved = { data: process.env.ORACLE_DATA_DIR, db: process.env.ORACLE_DB_PATH, local: process.env.ORACLE_DISABLE_LOCAL_VECTOR };
const dir = mkdtempSync(join(tmpdir(), 'query-embedder-split-'));
process.env.ORACLE_DATA_DIR = dir;
process.env.ORACLE_DB_PATH = join(dir, 'oracle.db');
process.env.ORACLE_DISABLE_LOCAL_VECTOR = 'false';
const restore = (key: string, value: string | undefined) => { if (value === undefined) delete process.env[key]; else process.env[key] = value; };

const far = fakeEmbedder({ dimensions: 4, fill: 1, models: [{ name: 'm', dimensions: 4 }] });
const near = fakeEmbedder({ dimensions: 4, fill: 1, models: [{ name: 'm', dimensions: 4 }] });
afterAll(async () => {
  far.stop(); near.stop();
  const { closeCachedVectorStores } = await import('@/vector/factory.ts');
  await closeCachedVectorStores();
  restore('ORACLE_DATA_DIR', saved.data); restore('ORACLE_DB_PATH', saved.db); restore('ORACLE_DISABLE_LOCAL_VECTOR', saved.local);
  rmSync(dir, { recursive: true, force: true });
});

test('with the document embedder unreachable, ?model=<collection> answers through the query embedder', async () => {
  const { configPath, generateDefaultConfig, writeVectorConfig } = await import('@/vector/config.ts');
  const { registerEmbedder } = await import('@/vector/embedder-registry.ts');
  const { closeCachedVectorStores, createVectorStoreForModel, getEmbeddingModels } = await import('@/vector/factory.ts');
  const { default: update } = await import('@/routes/vector/config-collection-update.ts');
  const { default: search } = await import('@/routes/vector/search.ts');

  const config = generateDefaultConfig();
  config.enabled = true;
  config.collections = {
    split: { collection: 'c_split', model: 'm', provider: 'ollama', adapter: 'sqlite-vec', dataPath: join(dir, 'vectors.db'), primary: true, embedder: { service: 'far' } },
  };
  writeVectorConfig(config, configPath(dir));
  registerEmbedder({ name: 'far', endpoint: far.endpoint, model: 'm' });
  registerEmbedder({ name: 'near', endpoint: near.endpoint, model: 'm' });

  const writer = createVectorStoreForModel(getEmbeddingModels().split); // the far box embeds the documents
  await writer.connect();
  await writer.addDocuments([
    { id: 'doc-a', document: 'alpha note', metadata: { type: 'learning', source_file: 'a.md' } },
    { id: 'doc-b', document: 'beta note', metadata: { type: 'learning', source_file: 'b.md' } },
  ]);
  await writer.close();
  expect(far.requests.some((r) => r.path === '/embed' && r.body?.type === 'passage')).toBe(true);

  const put = await new Elysia().use(update).handle(new Request('http://local/api/vector/config/split', {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ queryEmbedderService: 'near' }),
  }));
  expect(put.status).toBe(200);

  far.stop();                       // the far box goes away
  await closeCachedVectorStores();  // and the server builds its stores again, as after a restart

  const app = new Elysia().use(search.with({ boostResults: (_db, hits) => hits }));
  const res = await app.handle(new Request('http://local/api/vector/search?q=alpha&model=split'));
  const body = await res.json() as { results: Array<{ id: string }>; collection: string; message?: string };
  expect(res.status, body.message).toBe(200);
  expect(body.collection).toBe('split');
  expect(body.results.map((r) => r.id).sort()).toEqual(['doc-a', 'doc-b']);
  const queries = near.requests.filter((r) => r.path === '/embed');
  expect(queries).toHaveLength(1);
  expect(queries[0].body).toMatchObject({ texts: ['alpha'], type: 'query', model: 'm' });
});
