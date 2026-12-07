import { afterAll, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { like } from 'drizzle-orm';
import { mkdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

// GET /api/stats, the dashboard summary, GET /api/arra/spaces and the graph must not count documents on the server's own
// connection. Those counts walk every document; on a 524k-document index they held the one server thread for 0.3-10 s
// per call, and every other request waited (2026-12-07). Here the server connection throws on any document count, so
// the totals in the answers can only have come from the count worker's connection.
const saved = { dir: process.env.ORACLE_DATA_DIR, db: process.env.ORACLE_DB_PATH, worker: process.env.ORACLE_COUNT_WORKER };
const root = join(tmpdir(), `arra-off-thread-${Date.now()}-${Math.random().toString(16).slice(2)}`);
const dbPath = join(root, 'oracle.db');
mkdirSync(root, { recursive: true });
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = dbPath;
delete process.env.ORACLE_COUNT_WORKER;

const dbMod = await import('../../../src/db/index.ts');
dbMod.resetDefaultDatabaseForTests(dbPath);
const tenantMod = await import('../../../src/middleware/tenant.ts');
const { default: statsRoute } = await import('../../../src/routes/health/stats.ts');
const { default: dashboardRoutes } = await import('../../../src/routes/dashboard/routes.gen.ts');
const { default: spacesRoute } = await import('../../../src/routes/arra/spaces.ts');
const { default: graphRoute } = await import('../../../src/routes/arra/graph.ts');

const stamp = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const now = Date.now();
([['learning', true], ['learning', true], ['retro', false]] as const).forEach(([type, inFts], i) => {
  const id = `off-thread-${i}-${stamp}`;
  dbMod.db.insert(dbMod.oracleDocuments).values({
    id, tenantId: tenantMod.DEFAULT_TENANT_ID, type, sourceFile: `ψ/memory/off-thread-${i}.md`, concepts: '[]',
    createdAt: now, updatedAt: now, indexedAt: now, project: 'off-thread', createdBy: 'off-thread-test',
  }).run();
  if (inFts) dbMod.sqlite.query('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, `# ${id}`, '');
});

// From here on, the server connection refuses to count documents.
const original = { query: dbMod.sqlite.query, prepare: dbMod.sqlite.prepare };
function refuseDocumentCounts<F extends (sql: string, ...rest: never[]) => unknown>(run: F): F {
  return ((sql: string, ...rest: never[]) => {
    if (/count\s*\(|select\s+distinct/i.test(sql) && /oracle_documents|oracle_fts/i.test(sql)) {
      throw new Error(`document count on the server thread: ${sql.replace(/\s+/g, ' ').slice(0, 100)}`);
    }
    return run(sql, ...rest);
  }) as F;
}
dbMod.sqlite.query = refuseDocumentCounts(original.query);
dbMod.sqlite.prepare = refuseDocumentCounts(original.prepare);

function restore(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

afterAll(() => {
  dbMod.sqlite.query = original.query;
  dbMod.sqlite.prepare = original.prepare;
  dbMod.db.delete(dbMod.oracleDocuments).where(like(dbMod.oracleDocuments.id, `%${stamp}%`)).run();
  dbMod.closeDb();
  restore('ORACLE_DATA_DIR', saved.dir);
  restore('ORACLE_DB_PATH', saved.db);
  restore('ORACLE_COUNT_WORKER', saved.worker);
  rmSync(root, { recursive: true, force: true });
});

test('GET /api/stats carries document totals and FTS coverage counted by the worker', async () => {
  const app = new Elysia().use(statsRoute.with({
    vectorStats: async () => ({ vector: { enabled: true, count: 0, collection: 'oracle_knowledge' }, vectors: [] }),
    embedderRuntime: async () => ({ status: 'connected', provider: 'ollama', source: 'auto-default', explicit: false }),
  }));
  const response = await app.handle(new Request('http://local/api/stats'));
  const body = await response.json() as Record<string, any>;
  expect(response.status).toBe(200);
  expect(body.total).toBe(3);
  expect(body.by_type).toEqual({ learning: 2, retro: 1 });
  expect(body.fts).toEqual({ status: 'partial', indexed: 2, missing: 1 });
});

test('GET /api/dashboard/summary carries document totals counted by the worker', async () => {
  const fetchTenant = tenantMod.createTenantFetch((request) => dashboardRoutes.handle(request));
  const response = await fetchTenant(new Request('http://local/api/dashboard/summary'));
  const body = await response.json() as { documents: { total: number; by_type: Record<string, number> }; health: { last_indexed: string } };
  expect(response.status).toBe(200);
  expect(body.documents).toEqual({ total: 3, by_type: { learning: 2, retro: 1 } });
  expect(body.health.last_indexed).toBe(new Date(now).toISOString());
});

// The header's space switcher asks on every page load; its 1-3 s count made the header's 2 s ping time out.
test('GET /api/arra/spaces carries per-space document counts from the worker', async () => {
  const response = await new Elysia().use(spacesRoute).handle(new Request('http://local/api/arra/spaces'));
  const body = await response.json() as { ok: boolean; spaces: Array<{ id: string; docs: number }> };
  expect(response.status).toBe(200);
  expect(body.ok).toBe(true);
  expect(body.spaces[0]).toMatchObject({ id: 'self', docs: 3 });
});

// The Graph tab sorted every document on the server thread (9.1 s) and then counted them; the drawn documents are an
// index walk now, and the left-out count and the source list come from the worker (2026-12-07).
test('GET /api/arra/graph draws documents and takes its totals from the worker', async () => {
  const response = await new Elysia().use(graphRoute).handle(new Request('http://local/api/arra/graph?limit=2'));
  const body = await response.json() as { ok: boolean; nodes: Array<{ kind: string }>; sources: string[]; omitted: { documents: number } };
  expect(response.status).toBe(200);
  expect(body.nodes.filter((node) => node.kind === 'Document')).toHaveLength(2);
  expect(body.omitted.documents).toBe(1);
  expect(body.sources).toEqual(['self']);
});
