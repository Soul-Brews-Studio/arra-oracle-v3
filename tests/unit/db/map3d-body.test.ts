import { afterAll, expect, test } from 'bun:test';
import { mkdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

// GET /api/map3d took ~10 s cold on a 530k-document index, on the server thread, and the Studio chip read "offline"
// meanwhile (2026-12-07). The rows now come off an index walk, and the body is built where the worker can run it.
const saved = { dir: process.env.ORACLE_DATA_DIR, db: process.env.ORACLE_DB_PATH };
const root = join(tmpdir(), `arra-map3d-${Date.now()}-${Math.random().toString(16).slice(2)}`);
const dbPath = join(root, 'oracle.db');
mkdirSync(root, { recursive: true });
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = dbPath;

const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(dbPath);
const { buildMap3dBody, map3dRowsSql, withTotal } = await import('@/db/map3d-body.ts');

afterAll(() => {
  dbMod.closeDb();
  for (const [name, value] of [['ORACLE_DATA_DIR', saved.dir], ['ORACLE_DB_PATH', saved.db]] as const) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  rmSync(root, { recursive: true, force: true });
});

test('a tenant\'s newest documents come off idx_documents_tenant_indexed, not a sort of every row', () => {
  const sql = map3dRowsSql('default');
  const detail = (dbMod.sqlite.prepare(`EXPLAIN QUERY PLAN ${sql.rows}`).all(...sql.params, 50_000) as Array<{ detail: string }>)
    .map((row) => row.detail).join(' | ');
  expect(detail).toContain('idx_documents_tenant_indexed (tenant_id=?)');
  expect(detail).not.toContain('TEMP B-TREE');
});

test('the body is the JSON text the route sends as it is', () => {
  const body = JSON.parse(withTotal(buildMap3dBody(dbMod.sqlite, 'default'), 7));
  expect(body).toEqual({ total: 7, documents: [], pca_info: expect.objectContaining({ n_vectors: 7, n_dimensions: 3 }) });
});
