// /api/stats on a hub that hosts other oracles: the FTS counts are the default tenant's only, and they
// come from the document index + the FTS id index, not a scan of oracle_fts (3-9 s on a 3.8 GB hub).
import { afterAll, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const savedDataDir = process.env.ORACLE_DATA_DIR;
const savedDbPath = process.env.ORACLE_DB_PATH;
const root = mkdtempSync(join(tmpdir(), 'stats-fts-tenant-'));
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = join(root, 'hub.db');

const dbMod = await import('../../../src/db/index.ts');
const { createStatsEndpoint } = await import('../../../src/routes/health/stats.ts');
dbMod.resetDefaultDatabaseForTests(join(root, 'hub.db'));

function insertDoc(id: string, tenantId: string, withFts: boolean) {
  const now = Date.now();
  dbMod.sqlite.prepare('INSERT OR IGNORE INTO tenants (id, name, created_at) VALUES (?, ?, ?)').run(tenantId, tenantId, now);
  dbMod.db.insert(dbMod.oracleDocuments).values({
    id, tenantId, type: 'learning', sourceFile: `ψ/memory/${id}.md`, concepts: '[]',
    createdAt: now, updatedAt: now, indexedAt: now,
  }).run();
  if (withFts) dbMod.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, `text ${id}`, '');
}

afterAll(() => {
  if (savedDataDir === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = savedDataDir;
  if (savedDbPath === undefined) delete process.env.ORACLE_DB_PATH; else process.env.ORACLE_DB_PATH = savedDbPath;
  dbMod.resetDefaultDatabaseForTests(':memory:');
  if (existsSync(root)) rmSync(root, { recursive: true });
});

test('hub stats count only the default tenant in FTS, and say what is missing', async () => {
  insertDoc('mine-1', 'default', true);
  insertDoc('mine-2', 'default', true);
  insertDoc('mine-3', 'default', false);
  insertDoc('neo-1', 'neo', true);
  insertDoc('neo-2', 'neo', true);
  insertDoc('neo-3', 'neo', true);

  const vectorStats = async () => ({ vector: { enabled: true, count: 0, collection: 'c' } });
  const app = new Elysia({ prefix: '/api' }).use(createStatsEndpoint({ vectorStats, embedderRuntime: async () => ({ status: 'ok', provider: 'test' }) as never }));
  const body = await (await app.handle(new Request('http://local/api/stats'))).json() as Record<string, any>;

  expect(body.total_docs ?? body.total).toBe(3);
  expect(body.fts).toMatchObject({ status: 'partial', indexed: 2, missing: 1 });
});

test('stats never scan oracle_fts or wrap tenant_id in COALESCE (both defeat the indexes)', async () => {
  const dir = join(import.meta.dir, '../../../src/routes/health');
  for (const f of ['stats.ts', 'tenant-stats.ts', 'subsystems.ts']) {
    const code = (await Bun.file(join(dir, f)).text()).split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
    expect(code).not.toMatch(/FROM oracle_fts\s+f\b/);
    expect(code).not.toMatch(/count\('oracle_fts'\)|FROM oracle_fts['`]/);
    expect(code).not.toMatch(/COALESCE\([^)]*tenant/i);
  }
});
