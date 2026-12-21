/**
 * #3125: a server whose environment names a provider that left core starts anyway. The embedder is degraded with a
 * reason that names the provider and the plugin to install, vector search is off, and full-text search answers.
 * The probe is the real one (nothing injected); no other provider answers in its place.
 */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDatabase, oracleDocuments } from '@/db/index.ts';
import { clearEmbedderRuntimeStatusForTests } from '@/vector/embedder-config.ts';
import { OracleMCPServer } from '@/mcp/server.ts';
import { allToolGroups, callToolHandler } from './support/server.ts';

const ENV = ['ORACLE_DATA_DIR', 'ORACLE_HTTP_URL', 'ORACLE_VECTOR_ENABLED', 'ORACLE_RERANKER_URL', 'ORACLE_EMBEDDING_PROVIDER', 'ORACLE_EMBEDDER', 'ORACLE_EMBEDDER_BACKEND', 'EMBEDDER_TYPE', 'OLLAMA_BASE_URL', 'OLLAMA_HOST'];
const saved = Object.fromEntries(ENV.map((name) => [name, process.env[name]]));
const dir = mkdtempSync(join(tmpdir(), 'embedder-removed-'));
let queried = 0;

beforeAll(() => {
  for (const name of ENV) delete process.env[name];
  Object.assign(process.env, { ORACLE_DATA_DIR: dir, ORACLE_HTTP_URL: '', ORACLE_VECTOR_ENABLED: '1', ORACLE_EMBEDDER: 'openai', OLLAMA_BASE_URL: 'http://127.0.0.1:9' });
  clearEmbedderRuntimeStatusForTests();
});
afterAll(() => {
  rmSync(dir, { recursive: true, force: true }); clearEmbedderRuntimeStatusForTests();
  for (const name of ENV) { if (saved[name] === undefined) delete process.env[name]; else process.env[name] = saved[name]; }
});

test('ORACLE_EMBEDDER=openai without its plugin: degraded naming openai and arra-embed-openai, no vector query, full-text answers', async () => {
  const connection = createDatabase(':memory:');
  const now = Date.now();
  connection.db.insert(oracleDocuments).values({ id: 'fts-doc', type: 'learning', sourceFile: 'ψ/learn/fts.md', concepts: '["needle"]', createdAt: now, updatedAt: now, indexedAt: now }).run();
  connection.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run('fts-doc', 'A removed provider leaves lexical needle results', '["needle"]');
  const server = new OracleMCPServer({
    toolGroups: allToolGroups,
    embeddedDeps: {
      createVectorStoreForModel: () => ({ name: 'fake-vector', getStats: async () => ({ count: 0 }), query: async () => { queried += 1; return { ids: [], documents: [], distances: [], metadatas: [] }; }, connect: async () => {}, close: async () => {} }) as any,
      getEmbeddingModels: () => ({}), // nothing in the config: the environment names the provider
      createDatabase: () => connection,
    },
  });
  const originalError = console.error;
  console.error = () => {};
  try {
    const call = async (name: string, args: Record<string, unknown>) => JSON.parse((await callToolHandler(server)({ params: { name, arguments: args } })).content[0].text);
    const stats = await call('oracle_stats', {});
    expect(stats.vector_status).toBe('degraded');
    expect(stats.embedder_provider).toBe('openai');
    expect(stats.vector_reason).toContain('"openai"');
    expect(stats.vector_reason).toContain('arra-embed-openai');

    const search = await call('oracle_search', { query: 'needle', mode: 'hybrid', limit: 3 });
    expect(search.results.map((item: { id: string }) => item.id)).toContain('fts-doc');
    expect(search.metadata.vectorAvailable).toBe(false);
    expect(search.metadata.warning).toContain('arra-embed-openai');
    expect(queried).toBe(0);
  } finally {
    console.error = originalError;
    await server.cleanup();
  }
});
