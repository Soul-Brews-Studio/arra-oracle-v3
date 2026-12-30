// 0058 only adds: member_tokens and member_invites with their indexes, journalled in order; it applies to a database that is at 0057.
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from 'bun:test';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import * as schema from '@/db/schema.ts';
import { initializeDrizzleSqlite } from '@/storage/drizzle-sqlite.ts';

const MIGRATIONS = path.join(import.meta.dir, '..', '..', 'src', 'db', 'migrations');
const MIGRATION_0058 = 1797339600000; // 0058_member_tokens in meta/_journal.json
const columns = (sqlite: Database, table: string) => (sqlite.query(`SELECT name FROM pragma_table_info('${table}')`).all() as Array<{ name: string }>).map((c) => c.name);

test('the SQL only creates, and the journal lists 0058 right after 0057', () => {
  const sql = fs.readFileSync(path.join(MIGRATIONS, '0058_member_tokens.sql'), 'utf8');
  const statements = sql.split('--> statement-breakpoint').map((s) => s.replace(/^--(?!>).*$/gm, '').trim()).filter(Boolean);
  expect(statements.length).toBe(5); // two tables, three indexes
  expect(statements.every((s) => /^CREATE (UNIQUE )?(TABLE|INDEX) IF NOT EXISTS/.test(s))).toBe(true); // no DROP, ALTER, UPDATE or DELETE
  const journal = JSON.parse(fs.readFileSync(path.join(MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as { entries: Array<{ idx: number; tag: string; when: number }> };
  const tags = journal.entries.map((e) => e.tag);
  const at = tags.indexOf('0058_member_tokens');
  expect(tags[at - 1]).toBe('0057_text_fingerprint');
  expect(journal.entries.map((e) => e.idx)).toEqual(journal.entries.map((_, i) => i));
  expect(journal.entries[at].when).toBeGreaterThan(journal.entries[at - 1].when);
});

test('a database at 0057 gets the two tables and keeps its rows', () => {
  const sqlite = new Database(':memory:');
  const db = drizzle(sqlite, { schema });
  initializeDrizzleSqlite(db, sqlite);
  // the database as it was before 0058: no tables, 0058 not recorded, a tenant in it
  sqlite.exec('DROP TABLE member_tokens; DROP TABLE member_invites');
  sqlite.run('DELETE FROM __drizzle_migrations WHERE created_at >= ?', [MIGRATION_0058]); // 0058 and anything after it
  sqlite.run("INSERT INTO tenants (id, status, created_at, updated_at) VALUES ('keep', 'active', 1, 1) ON CONFLICT DO NOTHING");
  expect(sqlite.query("SELECT 1 FROM sqlite_master WHERE name IN ('member_tokens', 'member_invites')").all()).toHaveLength(0);

  initializeDrizzleSqlite(db, sqlite);

  expect(columns(sqlite, 'member_tokens')).toEqual(['id', 'token_hash', 'login', 'display_name', 'tenant_id', 'scope', 'created_at', 'last_used_at', 'revoked_at', 'created_by']);
  expect(columns(sqlite, 'member_invites')).toEqual(['id', 'code_hash', 'tenant_id', 'scope', 'created_by', 'created_at', 'expires_at', 'used_at', 'used_by']);
  const indexes = (sqlite.query("SELECT name FROM sqlite_master WHERE type = 'index' AND name IN ('idx_member_invites_hash', 'idx_member_tokens_hash', 'idx_member_tokens_login') ORDER BY name").all() as Array<{ name: string }>).map((i) => i.name);
  expect(indexes).toEqual(['idx_member_invites_hash', 'idx_member_tokens_hash', 'idx_member_tokens_login']);
  expect(sqlite.query("SELECT id FROM tenants WHERE id = 'keep'").all()).toEqual([{ id: 'keep' }]);
  sqlite.run("INSERT INTO member_tokens (id, token_hash, login, created_at) VALUES ('a', 'h', 'ann', 1)");
  expect(sqlite.query("SELECT scope, tenant_id, display_name FROM member_tokens").get()).toEqual({ scope: 'read', tenant_id: 'default', display_name: '' });
  expect(() => sqlite.run("INSERT INTO member_tokens (id, token_hash, login, created_at) VALUES ('b', 'h', 'bob', 1)")).toThrow(); // one row per token hash
});
