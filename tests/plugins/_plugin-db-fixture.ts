/** Fixtures for the plugin-db tests (#3132): a core-shaped sqlite file and a plugin directory with its own migrations. */
import { Database } from 'bun:sqlite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';

const CORE_MIGRATIONS = join(import.meta.dir, '../../src/db/migrations');

/** A sqlite file built by core's own journal (all of it, 0049 included), with `PRAGMA foreign_keys = ON` as the server sets it. */
export function openCoreDb(path: string): Database {
  const sqlite = new Database(path);
  sqlite.run('PRAGMA foreign_keys = ON');
  migrate(drizzle(sqlite), { migrationsFolder: CORE_MIGRATIONS });
  return sqlite;
}

/** Two forum threads with a message each, so an adoption has rows to lose. */
export function seedForum(sqlite: Database): void {
  const now = Date.now();
  for (const title of ['first thread', 'second thread']) {
    const { lastInsertRowid } = sqlite.prepare('INSERT INTO forum_threads (title, created_at, updated_at) VALUES (?, ?, ?)').run(title, now, now);
    sqlite.prepare('INSERT INTO forum_messages (thread_id, role, content, created_at) VALUES (?, ?, ?, ?)').run(lastInsertRowid, 'human', `hello in ${title}`, now);
  }
}

/** Core's forum DDL as a plugin's `0000_adopt.sql` writes it: IF NOT EXISTS everywhere, so a live DB changes nothing. */
export const FORUM_ADOPT_SQL = `CREATE TABLE IF NOT EXISTS forum_threads (
  id integer PRIMARY KEY AUTOINCREMENT NOT NULL, title text NOT NULL, created_by text DEFAULT 'human', status text DEFAULT 'active',
  issue_url text, issue_number integer, project text, created_at integer NOT NULL, updated_at integer NOT NULL, synced_at integer,
  tenant_id text DEFAULT 'default' NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS forum_messages (
  id integer PRIMARY KEY AUTOINCREMENT NOT NULL, thread_id integer NOT NULL, role text NOT NULL, content text NOT NULL, author text,
  principles_found integer, patterns_found integer, search_query text, comment_id integer, created_at integer NOT NULL,
  FOREIGN KEY (thread_id) REFERENCES forum_threads(id) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_message_thread ON forum_messages (thread_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_thread_status ON forum_threads (status);
`;

export interface DbPluginSpec {
  tables: string[];
  adopts?: string[];
  /** migration file name (without .sql) -> SQL, in journal order */
  migrations: Record<string, string>;
  entry?: string;
  routes?: boolean;
}

/** Writes `<base>/<name>/` with plugin.json (db block), migrations/ in drizzle's layout, and an index.ts. */
export function writeDbPlugin(base: string, name: string, spec: DbPluginSpec): string {
  const dir = join(base, name);
  const folder = join(dir, 'migrations');
  mkdirSync(join(folder, 'meta'), { recursive: true });
  const tags = Object.keys(spec.migrations);
  tags.forEach((tag) => writeFileSync(join(folder, `${tag}.sql`), spec.migrations[tag]));
  writeFileSync(join(folder, 'meta', '_journal.json'), JSON.stringify({
    version: '7', dialect: 'sqlite',
    entries: tags.map((tag, idx) => ({ idx, version: '6', when: 1_800_000_000_000 + idx * 1000, tag, breakpoints: true })),
  }));
  writeFileSync(join(dir, 'plugin.json'), JSON.stringify({
    name, version: '1.0.0', entry: './index.ts',
    db: { migrations: './migrations', tables: spec.tables, ...(spec.adopts ? { adopts: spec.adopts } : {}) },
    apiRoutes: [{ path: `/api/plugins/${name}/ping`, methods: ['GET'], handler: 'ping' }],
    mcpTools: [{ name: `${name.replaceAll('-', '_')}_ping`, description: 'ping', inputSchema: { type: 'object' }, handler: 'ping' }],
  }));
  writeFileSync(join(dir, 'index.ts'), spec.entry ?? 'export function ping() { return { ok: true, body: { pong: true } }; }\n');
  return dir;
}

export function count(sqlite: Database, table: string): number {
  return (sqlite.prepare(`SELECT count(*) AS n FROM "${table}"`).get() as { n: number }).n;
}

export function tableExists(sqlite: Database, table: string): boolean {
  return !!sqlite.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`).get(table);
}
