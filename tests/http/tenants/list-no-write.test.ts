// GET /api/tenants makes sure the default tenant exists. It ran INSERT ... ON CONFLICT DO NOTHING on every call: a
// write on a read, which the audit log recorded as "insert tenants" on each Studio page load (2026-12-08).
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmp = mkdtempSync(join(tmpdir(), 'arra-tenants-nowrite-'));
const saved = { db: process.env.ORACLE_DB_PATH, data: process.env.ORACLE_DATA_DIR };
process.env.ORACLE_DATA_DIR = tmp;
process.env.ORACLE_DB_PATH = join(tmp, 'oracle.db');
let cleanup = () => {};
afterAll(() => {
  cleanup();
  if (saved.db === undefined) delete process.env.ORACLE_DB_PATH; else process.env.ORACLE_DB_PATH = saved.db;
  if (saved.data === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = saved.data;
  rmSync(tmp, { recursive: true, force: true });
});

test('the default tenant is created once; later lists write nothing (no audited insert)', async () => {
  const dbModule = await import('../../../src/db/index.ts');
  dbModule.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
  cleanup = () => { dbModule.closeDb(); dbModule.resetDefaultDatabaseForTests(':memory:'); };
  const { ensureDefaultTenant } = await import('../../../src/routes/tenants/model.ts');
  const { runWithDbRequestContext } = await import('../../../src/middleware/db-context.ts');
  const inserts = () => (dbModule.sqlite.prepare(`SELECT count(*) AS n FROM audit_log WHERE what LIKE 'insert into "tenants"%'`).get() as { n: number }).n;

  runWithDbRequestContext('first', () => ensureDefaultTenant());
  expect(dbModule.sqlite.prepare(`SELECT id FROM tenants WHERE id = 'default'`).get()).toEqual({ id: 'default' });
  const before = inserts();
  runWithDbRequestContext('second', () => { ensureDefaultTenant(); ensureDefaultTenant(); });
  expect(inserts()).toBe(before);
});
