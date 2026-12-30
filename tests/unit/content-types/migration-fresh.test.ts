import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import * as schema from '@/db/schema.ts';
import { initializeDrizzleSqlite } from '@/storage/drizzle-sqlite.ts';

test('migrations apply on a fresh database: provenance columns, their indexes and node_field exist', () => {
  const sqlite = new Database(':memory:');
  initializeDrizzleSqlite(drizzle(sqlite, { schema }), sqlite);
  const cols = (sqlite.query('PRAGMA table_info(oracle_documents)').all() as Array<{ name: string; notnull: number }>);
  for (const name of ['said_by', 'posted_by', 'machine', 'said_at', 'room', 'source_kind']) expect(cols.find((c) => c.name === name)).toMatchObject({ notnull: 0 }); // all nullable
  const indexes = (sqlite.query("SELECT name FROM sqlite_master WHERE type = 'index'").all() as Array<{ name: string }>).map((i) => i.name);
  expect(indexes).toEqual(expect.arrayContaining(['idx_documents_tenant_said_by', 'idx_documents_tenant_room', 'idx_documents_tenant_said_at', 'idx_node_field_text', 'idx_node_field_num']));
  expect((sqlite.query('PRAGMA table_info(node_field)').all() as Array<{ name: string; pk: number }>).map((c) => `${c.name}:${c.pk}`)).toEqual([
    'tenant_id:0', 'node_id:1', 'field:2', 'delta:3', 'value_text:0', 'value_num:0',
  ]);
});

test('running the migrations again, and on a database that already has the columns, is harmless', () => {
  const sqlite = new Database(':memory:');
  const db = drizzle(sqlite, { schema });
  initializeDrizzleSqlite(db, sqlite);
  initializeDrizzleSqlite(db, sqlite);
  sqlite.exec('DELETE FROM __drizzle_migrations WHERE id = (SELECT MAX(id) FROM __drizzle_migrations)'); // 0055 forgotten, its columns still there
  initializeDrizzleSqlite(db, sqlite); // repairAdditiveMigrationDrift adopts the existing columns
  expect((sqlite.query("SELECT COUNT(*) n FROM pragma_table_info('oracle_documents') WHERE name = 'said_by'").get() as { n: number }).n).toBe(1);
});
