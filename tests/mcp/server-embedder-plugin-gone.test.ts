/**
 * #3125: a collection that chose an embedder plugin's service. While the plugin is loaded, the embedder is connected.
 * When the plugin is gone, the embedder turns degraded and names the service, and full-text search still answers
 * with a warning that names it. The embedder is probed for real (no injected probe); only the vector store is a fake.
 */
import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test';
import { rmSync } from 'node:fs';
import { createDatabase, oracleDocuments } from '@/db/index.ts';
import { configPath, generateDefaultConfig, loadVectorConfig, writeVectorConfig } from '@/vector/config.ts';
import { clearEmbedderRuntimeStatusForTests, readEmbedderRuntimeStatus } from '@/vector/embedder-config.ts';
import { OracleMCPServer } from '@/mcp/server.ts';
import { fakeEmbedder } from '@tests/helpers/fake-embedder.ts';
import { sandbox, writePlugin } from '@tests/helpers/embedder-plugin-fixture.ts';
import { allToolGroups, callToolHandler } from './support/server.ts';

const SERVICE = 'embed:embed-fx';
const PREFIX = '/api/plugins/embed-fx/server';
const fake = fakeEmbedder({ prefix: PREFIX, dimensions: 4, models: [{ name: 'fx-model', dimensions: 4 }] });
const box = sandbox('embedder-gone-', fake.endpoint);
const ENV = ['ORACLE_HTTP_URL', 'ORACLE_VECTOR_ENABLED', 'ORACLE_RERANKER_URL', 'ORACLE_EMBEDDER', 'ORACLE_EMBEDDING_PROVIDER', 'OLLAMA_BASE_URL'];
const saved = Object.fromEntries(ENV.map((name) => [name, process.env[name]]));
const preset = { collection: 'oracle_knowledge', model: 'fx-model', provider: 'remote', embedder: { backend: 'remote', service: SERVICE } } as const;

beforeAll(() => { for (const name of ENV) delete process.env[name]; process.env.ORACLE_HTTP_URL = ''; process.env.ORACLE_VECTOR_ENABLED = '1'; });
afterEach(() => clearEmbedderRuntimeStatusForTests());
afterAll(() => {
  box.restore(); fake.stop();
  for (const name of ENV) { if (saved[name] === undefined) delete process.env[name]; else process.env[name] = saved[name]; }
});

function server(connection: ReturnType<typeof createDatabase>) {
  return new OracleMCPServer({
    toolGroups: allToolGroups,
    embeddedDeps: {
      createVectorStoreForModel: () => ({ name: 'fake-vector', getStats: async () => ({ count: 0 }), query: async () => { throw new Error('vector skipped while degraded'); }, connect: async () => {}, close: async () => {} }) as any,
      getEmbeddingModels: () => ({ 'bge-m3': preset }),
      createDatabase: () => connection,
    },
  });
}

test('connected while the plugin is loaded; degraded and named once it is gone, and full-text search answers with the warning', async () => {
  const dir = writePlugin(box.root, 'embed-fx');
  const runtime = await box.load();
  const config = loadVectorConfig(configPath())!; // the registry wrote `embedders`; keep it and add the collection
  config.collections = { 'bge-m3': { ...generateDefaultConfig().collections['bge-m3'], ...preset, primary: true } as never };
  writeVectorConfig(config, configPath());

  const connected = await readEmbedderRuntimeStatus({ force: true });
  expect(connected).toMatchObject({ status: 'connected' });

  rmSync(dir, { recursive: true, force: true });
  await runtime.reload(); // the plugin is uninstalled: its service is unregistered
  clearEmbedderRuntimeStatusForTests();

  const connection = createDatabase(':memory:');
  const now = Date.now();
  connection.db.insert(oracleDocuments).values({ id: 'fts-doc', type: 'learning', sourceFile: 'ψ/learn/fts.md', concepts: '["needle"]', createdAt: now, updatedAt: now, indexedAt: now }).run();
  connection.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run('fts-doc', 'Lexical needle results survive a missing embedder service', '["needle"]');
  const mcp = server(connection);
  const originalError = console.error;
  console.error = () => {};
  try {
    const call = async (name: string, args: Record<string, unknown>) => JSON.parse((await callToolHandler(mcp)({ params: { name, arguments: args } })).content[0].text);
    const stats = await call('oracle_stats', {});
    expect(stats.vector_status).toBe('degraded');
    expect(stats.vector_reason).toContain(SERVICE);

    const search = await call('oracle_search', { query: 'needle', mode: 'hybrid', limit: 3 });
    expect(search.results.map((item: { id: string }) => item.id)).toContain('fts-doc');
    expect(search.metadata.vectorAvailable).toBe(false);
    expect(search.metadata.warning).toContain(SERVICE);
  } finally {
    console.error = originalError;
    await mcp.cleanup();
  }
});
