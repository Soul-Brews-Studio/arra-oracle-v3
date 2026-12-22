/**
 * Tier-made tools (#3432): a temp data dir, database and vault, set before the db and config modules load, and the
 * pieces their tests share. Embeddings are queued (ORACLE_INDEXER_ENQUEUE), so nothing calls an embedder.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { setEnv } from '@tests/_support/env-undo.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

export const root = tempDir('arra-tier-tool-');
export const restoreEnv = setEnv({
  HOME: path.join(root, 'home'), ORACLE_DATA_DIR: path.join(root, 'data'), ORACLE_DB_PATH: path.join(root, 'data', 'oracle.db'),
  ORACLE_REPO_ROOT: path.join(root, 'repo'), ORACLE_INDEXER_ENQUEUE: '1', ORACLE_HTTP_URL: undefined, ORACLE_API: undefined,
  NEO_ARRA_API: undefined, ORACLE_TENANT_TOKENS: undefined, ORACLE_PRIVATE_SPACES: undefined,
});
for (const dir of ['home', 'data', 'repo']) fs.mkdirSync(path.join(root, dir), { recursive: true });

export const dbMod = await import('@/db/index.ts');
export const { handleTierTool } = await import('@/tools/tier-tool.ts');
export const { runWithTenant } = await import('@/middleware/tenant.ts');
export const { defaultTiers } = await import('@/tiers/defaults.ts');
export const ctx = {
  db: dbMod.db, sqlite: dbMod.sqlite, repoRoot: path.join(root, 'repo'),
  vectorStore: null as any, vectorStatus: 'unknown' as const, version: 'test',
};

export const parse = (r: { content: Array<{ text?: string }> }) => JSON.parse(r.content[0].text!) as Record<string, any>;
export const remember = async (args: Record<string, unknown>, space?: string) =>
  runWithTenant(space, () => handleTierTool(ctx, 'remember', args));
export const row = (id: string) => dbMod.sqlite.prepare('SELECT * FROM oracle_documents WHERE id = ?').get(id) as Record<string, any>;
export const rows = () => (dbMod.sqlite.prepare('SELECT COUNT(*) n FROM oracle_documents').get() as { n: number }).n;

/** Every note file under the temp root. */
export const noteFiles = (): string[] => (fs.readdirSync(root, { recursive: true }) as string[]).filter((f) => f.endsWith('.md'));

/** Save `memory.tiers` as a server would have it; null = never saved (the defaults). */
export function saveTierList(change: null | ((tiers: ReturnType<typeof defaultTiers>) => unknown[])): void {
  dbMod.sqlite.prepare("DELETE FROM settings WHERE key = 'memory.tiers'").run();
  if (change) dbMod.setSetting('memory.tiers', JSON.stringify(change(defaultTiers())));
}

/** A second tier that brings its own tool, as an admin would add it. */
export const decisionTier = { key: 'decision', label: 'Decision', color: '#123456', enabled: true, search: 'normal', fade: 'never', tool: { verb: 'decide', description: 'Keep a decision.' } };

/** An MCP client on an embedded stdio-style server (no `remote` policy). */
export async function mcpSession(options: Record<string, unknown> = {}) {
  const { OracleMCPServer } = await import('@/mcp/server.ts');
  const server = new OracleMCPServer({ installSignalHandlers: false, watchPlugins: false, toolGroups: { search: true, knowledge: true, session: true, oracle: true, trace: true, standalone: true }, ...options });
  (server as any).getToolCtx = async () => ctx;
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0' }, { capabilities: {} });
  await Promise.all([server.connect(a), client.connect(b)]);
  return {
    client,
    names: async () => (await client.listTools()).tools.map((t) => t.name),
    call: async (name: string, args: Record<string, unknown>) => (await client.callTool({ name, arguments: args })) as any,
    close: async () => { await client.close(); (server as any).sqlite = null; (server as any).vectorStore = null; await server.cleanup(); },
  };
}

/** The search and tier routes behind the real tenant-fetch layer. */
export async function httpApp() {
  const { Elysia } = await import('elysia');
  const { default: search } = await import('@/routes/search/routes.gen.ts');
  const { default: tiers } = await import('@/routes/tiers/routes.gen.ts');
  const { FETCH_WRAPS } = await import('@/middleware/chain.ts');
  const app = new Elysia().use(search).use(tiers);
  return FETCH_WRAPS['tenant-fetch']((request) => app.handle(request));
}
