// GET /api/export/stats sizes the export inside SQLite (one aggregate per table) instead of loading every row
// and JSON.stringify-ing each table, which answered 500 "Out of memory" on a big database (2026-12-04).
// The size must still be what JSON.stringify of the rows Drizzle returns would give: checked byte for byte
// on rows with quotes, newlines, Thai, nulls, a JSON column, booleans and timestamps.
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getTableName } from 'drizzle-orm';

const root = mkdtempSync(join(tmpdir(), 'arra-export-size-'));
const saved = { data: process.env.ORACLE_DATA_DIR, db: process.env.ORACLE_DB_PATH };
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_DB_PATH = join(root, 'oracle.db');

const dbModule = await import('../../../src/db/index.ts');
const { activityLog } = await import('../../../src/db/logistics-schema.ts');
const { exportSizeQuery } = await import('../../../src/routes/export/stats.ts');
const { measureExportSize } = await import('../../../src/db/export-size.ts');
const { introspectDrizzleTables } = await import('../../../src/cli/commands/backup.ts');
const connection = dbModule.createDatabase(join(root, 'oracle.db'));

afterAll(() => {
  connection.storage.close();
  for (const [key, value] of [['ORACLE_DATA_DIR', saved.data], ['ORACLE_DB_PATH', saved.db]] as const) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
  dbModule.resetDefaultDatabaseForTests(':memory:');
  rmSync(root, { recursive: true, force: true });
});

test('per-table size equals JSON.stringify of the Drizzle rows, byte for byte', () => {
  const now = 1_766_000_000_000;
  connection.db.insert(dbModule.oracleDocuments).values([
    { id: 'doc-"a"\n\\ü', type: 'learning', sourceFile: 'psi/ภาษาไทย.md', concepts: '["x"]', createdAt: now, updatedAt: now, indexedAt: now, createdBy: null as any },
    { id: 'doc-b', type: 'learning', sourceFile: 'psi/b.md', concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now, createdBy: 'test' },
  ]).run();
  connection.db.insert(activityLog).values([
    { date: '2026-12-04', timestamp: 't', type: 'x', metadata: { a: [1, 'ข'], b: null } },
    { date: '2026-12-04', timestamp: 't', type: 'y', metadata: null },
  ]).run();

  const checked: string[] = [];
  for (const table of introspectDrizzleTables()) {
    let rows: Record<string, unknown>[];
    try { rows = (connection.db as any).select().from(table).all(); } catch { continue; }
    if (!rows.length) continue;
    const expected = rows.reduce((sum, row) => sum + Buffer.byteLength(JSON.stringify(row), 'utf8'), 0);
    expect([getTableName(table), measureExportSize((q) => connection.sqlite.query(q).get(), [exportSizeQuery(table)])]).toEqual([getTableName(table), { rows: rows.length, bytes: expected }]);
    checked.push(getTableName(table));
  }
  // The seeded tables plus menu_items (booleans, timestamps), which the database seeds on create.
  expect(checked).toEqual(expect.arrayContaining(['oracle_documents', 'activity_log', 'menu_items']));
});
