// 0059 only adds: member_blocks and its unique (tenant, login) index, journalled right after 0058; it applies to a database at 0058.
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from 'bun:test';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import * as schema from '@/db/schema.ts';
import { initializeDrizzleSqlite } from '@/storage/drizzle-sqlite.ts';

const MIGRATIONS = path.join(import.meta.dir, '..', '..', 'src', 'db', 'migrations');
const MIGRATION_0059 = 1797426000000; // 0059_member_blocks in meta/_journal.json

test('the SQL only creates, and the journal lists 0059 right after 0058', () => {
  const sql = fs.readFileSync(path.join(MIGRATIONS, '0059_member_blocks.sql'), 'utf8');
  const statements = sql.split('--> statement-breakpoint').map((s) => s.replace(/^--(?!>).*$/gm, '').trim()).filter(Boolean);
  expect(statements.length).toBe(2);
  expect(statements.every((s) => /^CREATE (UNIQUE )?(TABLE|INDEX) IF NOT EXISTS/.test(s))).toBe(true);
  const journal = JSON.parse(fs.readFileSync(path.join(MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as { entries: Array<{ idx: number; tag: string; when: number }> };
  const at = journal.entries.findIndex((e) => e.tag === '0059_member_blocks');
  expect(journal.entries[at - 1].tag).toBe('0058_member_tokens');
  expect(journal.entries[at]).toMatchObject({ idx: 59, when: MIGRATION_0059 });
  expect(journal.entries[at].when).toBeGreaterThan(journal.entries[at - 1].when);
});

test('a database at 0058 gets the table, keeps its tokens, and allows one block per login per space', () => {
  const sqlite = new Database(':memory:');
  const db = drizzle(sqlite, { schema });
  initializeDrizzleSqlite(db, sqlite);
  sqlite.exec('DROP TABLE member_blocks');
  sqlite.run('DELETE FROM __drizzle_migrations WHERE created_at >= ?', [MIGRATION_0059]);
  sqlite.run("INSERT INTO member_tokens (id, token_hash, login, created_at) VALUES ('a', 'h', 'ann', 1)");

  initializeDrizzleSqlite(db, sqlite);

  const columns = (sqlite.query("SELECT name FROM pragma_table_info('member_blocks')").all() as Array<{ name: string }>).map((c) => c.name);
  expect(columns).toEqual(['id', 'tenant_id', 'login', 'blocked_at', 'blocked_by', 'unblocked_at', 'unblocked_by']);
  expect(sqlite.query("SELECT login FROM member_tokens").all()).toEqual([{ login: 'ann' }]);
  sqlite.run("INSERT INTO member_blocks (id, login, blocked_at) VALUES ('b1', 'ann', 1)");
  sqlite.run("INSERT INTO member_blocks (id, tenant_id, login, blocked_at) VALUES ('b2', 'acme', 'ann', 1)");
  expect(() => sqlite.run("INSERT INTO member_blocks (id, login, blocked_at) VALUES ('b3', 'ann', 2)")).toThrow();
});
