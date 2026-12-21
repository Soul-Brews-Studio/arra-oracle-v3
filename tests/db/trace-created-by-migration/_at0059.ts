/** A database as it was at 0059 (no trace_log.created_by, its two indexes, or ledger row), then upgraded by the real migrator. */
import { Database } from 'bun:sqlite';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import * as schema from '@/db/schema.ts';
import { initializeDrizzleSqlite } from '@/storage/drizzle-sqlite.ts';

export const MIGRATION_0060 = 1797598800000;
export const T1_0060 = 1797512400000; // wip/traces-t1-server's own 0060: a different `when`, on purpose
export const names = (sqlite: Database, table: string) => (sqlite.query(`SELECT name FROM pragma_table_info('${table}')`).all() as Array<{ name: string }>).map((c) => c.name);
export const indexes = (sqlite: Database) => (sqlite.query("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'trace_log' ORDER BY name").all() as Array<{ name: string }>).map((i) => i.name);

export function dbAt0059() {
  const sqlite = new Database(':memory:');
  const db = drizzle(sqlite, { schema });
  initializeDrizzleSqlite(db, sqlite);
  sqlite.exec('DROP INDEX idx_trace_owned_session; DROP INDEX idx_trace_tenant_session; ALTER TABLE trace_log DROP COLUMN created_by;');
  sqlite.run('DELETE FROM __drizzle_migrations WHERE created_at >= ?', [MIGRATION_0060]);
  sqlite.run("INSERT INTO trace_log (trace_id, query, session_id, created_at, updated_at) VALUES ('old-1', 'before', 's1', 1, 1)");
  return { sqlite, upgrade: () => initializeDrizzleSqlite(db, sqlite) };
}
