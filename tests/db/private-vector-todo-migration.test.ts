// 0063 only adds: private_vector_todo, one row per note of a space, journalled right after 0062; it applies to a database at 0062.
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from 'bun:test';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import * as schema from '@/db/schema.ts';
import { initializeDrizzleSqlite } from '@/storage/drizzle-sqlite.ts';

const MIGRATIONS = path.join(import.meta.dir, '..', '..', 'src', 'db', 'migrations');

test('the SQL only creates, and the journal lists 0063 right after 0062', () => {
  const sql = fs.readFileSync(path.join(MIGRATIONS, '0063_private_vector_todo.sql'), 'utf8').replace(/^--.*$/gm, '').trim();
  expect(sql).toMatch(/^CREATE TABLE IF NOT EXISTS `private_vector_todo` \([^;]*\);$/);
  const { entries } = JSON.parse(fs.readFileSync(path.join(MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as { entries: Array<{ idx: number; tag: string; when: number }> };
  const at = entries.findIndex((entry) => entry.tag === '0063_private_vector_todo');
  expect(entries[at - 1]!.tag).toBe('0062_indexing_status_tenant');
  expect(entries[at]!.idx).toBe(63);
  expect(entries[at]!.when).toBeGreaterThan(entries[at - 1]!.when);
});

test('a database at 0062 gets the table, with one row per note', () => {
  const sqlite = new Database(':memory:'), db = drizzle(sqlite, { schema });
  initializeDrizzleSqlite(db, sqlite);
  sqlite.exec('DROP TABLE private_vector_todo');
  sqlite.run('DELETE FROM __drizzle_migrations WHERE created_at >= 1797861600000');
  initializeDrizzleSqlite(db, sqlite);
  expect((sqlite.query("SELECT name FROM pragma_table_info('private_vector_todo')").all() as Array<{ name: string }>).map((column) => column.name)).toEqual(['tenant_id', 'doc_id', 'rev', 'tries']);
  sqlite.run("INSERT INTO private_vector_todo (tenant_id, doc_id, rev) VALUES ('relic', 'a', '1'), ('cedar', 'a', '2')");
  expect(() => sqlite.run("INSERT INTO private_vector_todo (tenant_id, doc_id, rev) VALUES ('relic', 'a', '3')")).toThrow();
});
