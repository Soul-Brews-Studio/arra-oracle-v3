// #3383: fanout and export behind the real tenant-fetch layer, over a fake store holding a default note, a cedar note,
// a relic (private space) note and a rowless vector. The relic text must never appear in any answer.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Elysia } from 'elysia';
import { QueryCache } from '@/vector/query-cache.ts';

process.env.ORACLE_PRIVATE_SPACES = 'relic';
const root = mkdtempSync(path.join(tmpdir(), 'arra-vector-tenant-'));
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = path.join(root, 'oracle.db');
const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const now = Date.now();
for (const id of ['cedar', 'relic']) {
  dbMod.sqlite.prepare('INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(id, id, 'active', now, now);
}
export const RELIC_TEXT = 'relic-secret-text-never-shown';
export const ROWS = [
  { id: 'def-1', tenant: 'default', text: 'default note text' },
  { id: 'cedar-1', tenant: 'cedar', text: 'cedar note text' },
  { id: 'relic-1', tenant: 'relic', text: RELIC_TEXT },
  { id: 'rowless-1', tenant: null, text: 'rowless vector text' },
  // no document row, but its metadata names another tenant: no reader but that tenant may get it
  { id: 'tagged-1', tenant: null, text: 'tagged other tenant text', meta: { tenant_id: 'other' } },
] as Array<{ id: string; tenant: string | null; text: string; meta?: Record<string, string> }>;
for (const row of ROWS.filter((r) => r.tenant)) {
  dbMod.db.insert(dbMod.oracleDocuments).values({
    id: row.id, tenantId: row.tenant!, type: 'learning', sourceFile: `ψ/${row.id}.md`, concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now,
  }).run();
}

export const store = {
  query: async () => ({
    ids: ROWS.map((r) => r.id), distances: ROWS.map(() => 0.1), documents: ROWS.map((r) => r.text),
    metadatas: ROWS.map((r) => ({ type: 'learning', source_file: `${r.id}.md`, ...r.meta })),
  }),
  getStats: async () => ({ count: ROWS.length }),
  connect: async () => {}, close: async () => {}, ensureCollection: async () => {},
  getAllEmbeddings: async () => ({
    ids: ROWS.map((r) => r.id), documents: ROWS.map((r) => r.text),
    embeddings: ROWS.map(() => [0, 0, 0]), metadatas: ROWS.map((r) => ({ ...r.meta })),
  }),
};

const { vectorFanoutRoutes, vectorExportRoutes } = await import('@tests/http/vector/_clusters.ts');
const { FETCH_WRAPS } = await import('@/middleware/chain.ts');
const app = new Elysia()
  .use(vectorFanoutRoutes({
    cache: new QueryCache<unknown>(),
    getModels: () => ({ local: { collection: 'local_docs', model: 'bge-m3', adapter: 'lancedb' as const } }),
    getStore: async () => store,
  }))
  .use(vectorExportRoutes({ getModels: () => ({ local: {}, remote: { adapter: 'proxy' } }), getStore: () => store as never }));
const handler = FETCH_WRAPS['tenant-fetch']((request) => app.handle(request));

export const CEDAR = { 'X-Oracle-Tenant': 'cedar' };
export async function ask(route: string, headers: Record<string, string> = {}): Promise<{ status: number; text: string }> {
  const res = await handler(new Request(`http://local${route}`, { headers }));
  return { status: res.status, text: await res.text() };
}
export const fanoutIds = (text: string): string[] => (JSON.parse(text).results as Array<{ id: string }>).map((r) => r.id).sort();
export const exportIds = (text: string): string[] => (JSON.parse(text) as Array<{ id: string }>).map((r) => r.id).sort();
