// An MCP session opens the database by itself, and that can fail: another program has it to itself for a moment, or the disk says no. The server the session is in goes on,
// the tool that is asked meanwhile says why, and the next one tries again.
import { afterEach, expect, test } from 'bun:test';
import { createDatabase } from '@/db/index.ts';
import { OracleMCPServer } from '@/mcp/server.ts';
import { clearEmbedderRuntimeStatusForTests } from '@/vector/embedder-config.ts';
import { allToolGroups, callToolHandler } from './support/server.ts';

const url = process.env.ORACLE_HTTP_URL;
afterEach(() => { if (url === undefined) delete process.env.ORACLE_HTTP_URL; else process.env.ORACLE_HTTP_URL = url; clearEmbedderRuntimeStatusForTests(); });

const session = (openDatabase: () => unknown) => new OracleMCPServer({
  toolGroups: allToolGroups,
  embeddedDeps: {
    createVectorStoreForModel: () => ({ close: async () => {}, getStats: async () => ({ count: 0 }) }), getEmbeddingModels: () => ({ 'bge-m3': { collection: 'oracle_knowledge', model: 'bge-m3', provider: 'ollama' } }),
    createDatabase: openDatabase, probeEmbedder: async () => ({ status: 'degraded', provider: 'ollama', source: 'auto-default', explicit: false, reason: 'made up', checkedAt: 'now' }),
  } as never,
});
const stats = async (server: OracleMCPServer) => { const { isError, content } = await callToolHandler(server)({ params: { name: 'oracle_stats', arguments: {} } }); return { isError: !!isError, text: String(content[0].text) }; };

test('a session that cannot open the database ends nothing, and opens it for the next tool that is asked', async () => {
  process.env.ORACLE_HTTP_URL = '';
  const connection = createDatabase(':memory:'), unheard: unknown[] = [], hear = (error: unknown) => { unheard.push(error); };
  let tries = 0;
  process.on('unhandledRejection', hear);
  const server = session(() => { tries += 1; if (tries < 3) throw new Error('disk I/O error'); return connection; });
  try {
    await Bun.sleep(30);
    expect([tries, unheard]).toEqual([1, []]);
    const second = await stats(server);
    expect([tries, second.isError, /disk I\/O error/.test(second.text)]).toEqual([2, true, true]);
    await Bun.sleep(5);
    expect([(await stats(server)).isError, tries]).toEqual([false, 3]);
    expect([(await stats(server)).isError, tries, unheard]).toEqual([false, 3, []]);
  } finally { process.off('unhandledRejection', hear); await server.cleanup(); }
});
