/** #3125: a fresh install (no embedder plugin, no embedder configured) starts degraded, and full-text search works. The probe is the real one. */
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
const dir = mkdtempSync(join(tmpdir(), 'embedder-fresh-mcp-'));

beforeAll(() => { for (const name of ENV) delete process.env[name]; Object.assign(process.env, { ORACLE_DATA_DIR: dir, ORACLE_HTTP_URL: '', ORACLE_VECTOR_ENABLED: '1' }); clearEmbedderRuntimeStatusForTests(); });
afterAll(() => {
  rmSync(dir, { recursive: true, force: true }); clearEmbedderRuntimeStatusForTests();
  for (const name of ENV) { if (saved[name] === undefined) delete process.env[name]; else process.env[name] = saved[name]; }
});

test('oracle_stats says degraded, oracle_search returns the full-text hit with a warning', async () => {
  const connection = createDatabase(':memory:');
  const now = Date.now();
  connection.db.insert(oracleDocuments).values({ id: 'fts-doc', type: 'learning', sourceFile: 'ψ/learn/fts.md', concepts: '["needle"]', createdAt: now, updatedAt: now, indexedAt: now }).run();
  connection.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run('fts-doc', 'A fresh install finds lexical needle results', '["needle"]');
  const server = new OracleMCPServer({
    toolGroups: allToolGroups,
    embeddedDeps: {
      createVectorStoreForModel: () => ({ name: 'fake-vector', getStats: async () => ({ count: 0 }), query: async () => { throw new Error('vector skipped while degraded'); }, connect: async () => {}, close: async () => {} }) as any,
      getEmbeddingModels: () => ({}), // nothing configured: the probe gets no preset and reads only the environment
      createDatabase: () => connection,
    },
  });
  const originalError = console.error;
  console.error = () => {};
  try {
    const call = async (name: string, args: Record<string, unknown>) => JSON.parse((await callToolHandler(server)({ params: { name, arguments: args } })).content[0].text);
    expect((await call('oracle_stats', {})).vector_status).toBe('degraded');
    const search = await call('oracle_search', { query: 'needle', mode: 'hybrid', limit: 3 });
    expect(search.results.map((item: { id: string }) => item.id)).toContain('fts-doc');
    expect(search.metadata.warning).toContain('FTS5');
  } finally {
    console.error = originalError;
    await server.cleanup();
  }
});
