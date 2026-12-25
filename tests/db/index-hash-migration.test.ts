/** Migration 0056 adds oracle_documents.index_hash (nullable) to an existing database and changes nothing else. */
import { afterEach, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as schema from '@/db/schema.ts';
import { createDatabase } from '@/db/index.ts';
import { initializeDrizzleSqlite } from '@/storage/drizzle-sqlite.ts';

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });

const MIGRATION_0056 = 1797166800000; // 0056_documents_index_hash in meta/_journal.json

/** A database as it was before 0056: full schema, the column gone, the migration forgotten, two rows in it. */
function pre0056Db() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-index-hash-'));
  dirs.push(dir);
  const file = path.join(dir, 'oracle.db');
  createDatabase(file).storage.close();
  const sqlite = new Database(file);
  sqlite.run('ALTER TABLE oracle_documents DROP COLUMN index_hash');
  sqlite.run('DELETE FROM __drizzle_migrations WHERE created_at >= ?', [MIGRATION_0056]);
  for (const id of ['a', 'b']) sqlite.run(`INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at) VALUES (?, 'learning', ?, '[]', 1, 2, 3)`, [id, `ψ/memory/learnings/${id}.md`]);
  return sqlite;
}

const shape = (s: Database) => (s.query("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name NOT LIKE '%_fts%' ORDER BY type, name").all() as Array<{ name: string; sql: string | null }>);

test('upgrading an existing database adds one nullable column, keeps every row, and changes no other table or index', () => {
  const sqlite = pre0056Db();
  const before = shape(sqlite);
  expect((sqlite.query("SELECT COUNT(*) n FROM pragma_table_info('oracle_documents') WHERE name = 'index_hash'").get() as { n: number }).n).toBe(0);
  const rowsBefore = sqlite.query('SELECT * FROM oracle_documents ORDER BY id').all();

  initializeDrizzleSqlite(drizzle(sqlite, { schema }), sqlite);

  expect(sqlite.query("SELECT type, \"notnull\" AS required, dflt_value FROM pragma_table_info('oracle_documents') WHERE name = 'index_hash'").get()).toEqual({ type: 'TEXT', required: 0, dflt_value: null });
  expect(sqlite.query('SELECT * FROM oracle_documents ORDER BY id').all()).toEqual(rowsBefore.map((r) => ({ ...(r as object), index_hash: null })));
  const after = shape(sqlite);
  expect(after.map((o) => o.name)).toEqual(before.map((o) => o.name)); // no table, index or trigger added or dropped
  const changed = after.filter((o, i) => o.sql !== before[i].sql).map((o) => o.name);
  expect(changed).toEqual(['oracle_documents']); // only its definition grew
});

test('running the upgrade again, or over a database that already has the column, is harmless', () => {
  const sqlite = pre0056Db();
  const db = drizzle(sqlite, { schema });
  initializeDrizzleSqlite(db, sqlite);
  initializeDrizzleSqlite(db, sqlite);
  sqlite.run('DELETE FROM __drizzle_migrations WHERE created_at >= ?', [MIGRATION_0056]); // 0056 forgotten, its column still there
  initializeDrizzleSqlite(db, sqlite);
  expect((sqlite.query("SELECT COUNT(*) n FROM pragma_table_info('oracle_documents') WHERE name = 'index_hash'").get() as { n: number }).n).toBe(1);
});
