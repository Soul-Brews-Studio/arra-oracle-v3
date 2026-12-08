import { describe, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';

const FOLDER = join(import.meta.dir, '../../src/db/migrations');

describe('core migration 0049 plugin_tables (#3132)', () => {
  test('a fresh core journal creates plugin_tables: one owner per table, indexed by plugin', () => {
    const sqlite = new Database(':memory:');
    migrate(drizzle(sqlite), { migrationsFolder: FOLDER });
    expect(sqlite.prepare('PRAGMA table_info(plugin_tables)').all().map((c: any) => [c.name, c.type, c.notnull, c.pk]))
      .toEqual([['table_name', 'TEXT', 1, 1], ['plugin', 'TEXT', 1, 0], ['adopted_at', 'INTEGER', 1, 0]]);
    expect(sqlite.prepare(`SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'plugin_tables' AND name NOT LIKE 'sqlite_%'`).all())
      .toEqual([{ name: 'idx_plugin_tables_plugin' }]);
    sqlite.prepare('INSERT INTO plugin_tables VALUES (?, ?, ?)').run('forum_threads', 'forum', 1);
    expect(() => sqlite.prepare('INSERT INTO plugin_tables VALUES (?, ?, ?)').run('forum_threads', 'other', 2)).toThrow();
  });

  test('0049 is stamped after 0048, or a DB that already has 0048 would skip it', () => {
    const entries = JSON.parse(readFileSync(join(FOLDER, 'meta/_journal.json'), 'utf8')).entries as Array<{ tag: string; when: number }>;
    const at = entries.findIndex((entry) => entry.tag === '0049_plugin_tables');
    expect(at).toBe(49);
    expect(entries[at].when).toBeGreaterThan(entries[at - 1].when);
  });

  test('re-running the SQL over a DB that has the table is a no-op', () => {
    const sqlite = new Database(':memory:');
    migrate(drizzle(sqlite), { migrationsFolder: FOLDER });
    sqlite.prepare('INSERT INTO plugin_tables VALUES (?, ?, ?)').run('t', 'p', 1);
    for (const statement of readFileSync(join(FOLDER, '0049_plugin_tables.sql'), 'utf8').split('--> statement-breakpoint')) sqlite.run(statement);
    expect(sqlite.prepare('SELECT count(*) AS n FROM plugin_tables').get()).toEqual({ n: 1 });
  });
});
