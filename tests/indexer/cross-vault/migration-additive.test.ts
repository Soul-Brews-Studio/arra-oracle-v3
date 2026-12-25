import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from 'bun:test';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { tempDir } from '@tests/_support/temp-dir.ts';

const MIGRATIONS = path.join(import.meta.dir, '..', '..', '..', 'src', 'db', 'migrations');
/** The migrations as they were when `last` was the newest: later ones must not decide what this test sees. */
function migrationsUpTo(last: string): string {
  const folder = tempDir('migrations-up-to-');
  const journal = JSON.parse(fs.readFileSync(path.join(MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as { entries: Array<{ tag: string }> };
  journal.entries.length = journal.entries.findIndex((entry) => entry.tag === last) + 1;
  fs.mkdirSync(path.join(folder, 'meta'));
  fs.writeFileSync(path.join(folder, 'meta', '_journal.json'), JSON.stringify(journal));
  for (const { tag } of journal.entries) fs.copyFileSync(path.join(MIGRATIONS, `${tag}.sql`), path.join(folder, `${tag}.sql`));
  return folder;
}
const schemaOf = (sqlite: Database, table: string) => sqlite.query(`SELECT name, type, "notnull", dflt_value, pk FROM pragma_table_info('${table}')`).all();
const indexNames = (sqlite: Database) => (sqlite.query("SELECT name FROM sqlite_master WHERE type = 'index' ORDER BY name").all() as Array<{ name: string }>).map((i) => i.name);

test('0057 only adds: the new table and its index, and nothing else in the SQL', () => {
  const sql = fs.readFileSync(path.join(MIGRATIONS, '0057_text_fingerprint.sql'), 'utf8');
  const statements = sql.split('--> statement-breakpoint').map((s) => s.replace(/^--(?!>).*$/gm, '').trim()).filter(Boolean);
  expect(statements).toHaveLength(2);
  expect(statements[0]).toMatch(/^CREATE TABLE IF NOT EXISTS `oracle_text_fingerprint`/);
  expect(statements[1]).toMatch(/^CREATE INDEX IF NOT EXISTS `idx_text_fingerprint_lookup` ON `oracle_text_fingerprint`/);
  expect(statements.every((s) => s.startsWith('CREATE '))).toBe(true); // no DROP, ALTER, UPDATE or DELETE statement
  const journal = JSON.parse(fs.readFileSync(path.join(MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as { entries: Array<{ tag: string }> };
  expect(journal.entries.map((e) => e.tag)).toContain('0057_text_fingerprint');
});

test('it applies to an existing database: the rows and every other table stay as they were', () => {
  const sqlite = new Database(':memory:');
  const db = drizzle(sqlite);
  migrate(db, { migrationsFolder: migrationsUpTo('0056_documents_index_hash') }); // the database as it was before 0057, with a note in it
  sqlite.run("INSERT INTO tenants (id, status, created_at, updated_at) VALUES ('default', 'active', 1, 1) ON CONFLICT DO NOTHING");
  sqlite.run("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, project) VALUES ('n1', 'default', 'learning', 'a.md', '[]', 1, 1, 1, 'p')");
  const before = { docs: schemaOf(sqlite, 'oracle_documents'), jobs: schemaOf(sqlite, 'indexing_jobs'), indexes: indexNames(sqlite) };
  expect(sqlite.query("SELECT 1 FROM sqlite_master WHERE name = 'oracle_text_fingerprint'").get()).toBeNull();

  migrate(db, { migrationsFolder: migrationsUpTo('0057_text_fingerprint') });

  expect(schemaOf(sqlite, 'oracle_text_fingerprint').map((c) => (c as { name: string }).name)).toEqual(['doc_id', 'tenant_id', 'fingerprint', 'chars']);
  expect(indexNames(sqlite).filter((n) => !before.indexes.includes(n))).toEqual(['idx_text_fingerprint_lookup', 'sqlite_autoindex_oracle_text_fingerprint_1']);
  expect(before.indexes.every((n) => indexNames(sqlite).includes(n))).toBe(true); // no index went
  expect(schemaOf(sqlite, 'oracle_documents')).toEqual(before.docs);
  expect(schemaOf(sqlite, 'indexing_jobs')).toEqual(before.jobs);
  expect(sqlite.query("SELECT id, project, superseded_by FROM oracle_documents").all()).toEqual([{ id: 'n1', project: 'p', superseded_by: null }]);
  expect((sqlite.query('SELECT COUNT(*) AS n FROM oracle_text_fingerprint').get() as { n: number }).n).toBe(0);
  // a fingerprint goes when its document goes (the server opens its connections with foreign keys on)
  sqlite.run('PRAGMA foreign_keys = ON');
  sqlite.run("INSERT INTO oracle_text_fingerprint (doc_id, fingerprint, chars) VALUES ('n1', 'abc', 3)");
  sqlite.run("DELETE FROM oracle_documents WHERE id = 'n1'");
  expect((sqlite.query('SELECT COUNT(*) AS n FROM oracle_text_fingerprint').get() as { n: number }).n).toBe(0);
});
