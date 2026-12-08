/**
 * `host.db` (#3133): core's own SQLite connection (src/db/index.ts), through four calls.
 *
 * Read-only unless plugin.json says `"host": { "write": ["db"] }`. A read-only plugin's statements run with
 * `PRAGMA query_only` on, so SQLite itself refuses an INSERT, a DELETE or a `WITH ... DELETE`; no SQL parsing here.
 * With `write` declared a statement may touch only tables the plugin owns in `plugin_tables` (#3132, db-ownership.ts).
 * `setHostDbWriteGuard` replaces that check (tests, a stricter host). Every statement goes through `connection()` and
 * `assertWrite()` below, so those two are the one place to wrap.
 */
import { sqlite } from '@/db/index.ts';
import { assertOwnsWrites } from './db-ownership.ts';
import type { HostDb } from './types.ts';

type Params = unknown[];
type Statement = { all(...p: Params): unknown[]; get(...p: Params): unknown; run(...p: Params): { changes: number; lastInsertRowid: number | bigint } };
export type HostDbConnection = { query(sql: string): Statement; exec(sql: string): void };
export type HostDbWriteGuard = (plugin: string, sql: string) => void;

let writeGuard: HostDbWriteGuard | null = null;
/** Replace the ownership check with `guard` (it throws to refuse); `null` brings the ownership check back. */
export function setHostDbWriteGuard(guard: HostDbWriteGuard | null): void { writeGuard = guard; }

let override: HostDbConnection | null = null;
/** Tests: run against a connection of their own instead of the server's. */
export function setHostDbConnection(conn: HostDbConnection | null): void { override = conn; }

const connection = (): HostDbConnection => override ?? (sqlite as unknown as HostDbConnection);

function assertWrite(plugin: string, canWrite: boolean, sql: string): void {
  if (!canWrite) throw new Error(`plugin ${plugin} cannot write: add "host": { "write": ["db"] } to its plugin.json`);
  if (writeGuard) writeGuard(plugin, sql); else assertOwnsWrites(connection() as never, plugin, sql);
}

/** `host.db` for one plugin. */
export function createHostDb(plugin: string, canWrite: boolean): HostDb {
  // A read runs with query_only on whatever the plugin declared: a write goes through run() and its guard, never through all()/get().
  const read = <T>(sql: string, fn: (statement: Statement) => T): T => {
    const conn = connection();
    conn.exec('PRAGMA query_only = ON');
    try { return fn(conn.query(sql)); } finally { conn.exec('PRAGMA query_only = OFF'); }
  };
  const db: HostDb = {
    all: <T>(sql: string, params: Params = []) => read(sql, (statement) => statement.all(...params) as T[]),
    get: <T>(sql: string, params: Params = []) => read(sql, (statement) => (statement.get(...params) ?? null) as T | null),
    run: (sql, params = []) => { assertWrite(plugin, canWrite, sql); return connection().query(sql).run(...params); },
    transaction: <T>(fn: (inner: HostDb) => T): T => {
      assertWrite(plugin, canWrite, 'BEGIN');
      const conn = connection();
      conn.exec('BEGIN');
      try {
        const out = fn(db);
        if (out instanceof Promise) throw new Error('host.db.transaction is synchronous: the callback must not await');
        conn.exec('COMMIT');
        return out;
      } catch (error) {
        try { conn.exec('ROLLBACK'); } catch { /* already rolled back */ }
        throw error;
      }
    },
  };
  return db;
}
