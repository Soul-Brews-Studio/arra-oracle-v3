/**
 * Every connection waits for a lock instead of failing at once (2026-12-08).
 *
 * The server, the indexer daemon, the indexer CLI, the MCP server and the count workers open the same file. The main
 * opener (storage/drizzle-sqlite.ts) set busy_timeout = 5000; six others set nothing, so SQLite's default of 0 made
 * them throw SQLITE_BUSY the moment another connection held the lock: the CLI on any write, and the read-only ones
 * during WAL recovery or a checkpoint.
 */
import type { Database } from 'bun:sqlite';

export const BUSY_TIMEOUT_MS = 5000;

/** Set busy_timeout on a connection that was opened by hand; returns the same connection. */
export function withBusyTimeout<T extends Pick<Database, 'exec'>>(db: T, ms = BUSY_TIMEOUT_MS): T {
  db.exec(`PRAGMA busy_timeout = ${Math.max(0, Math.floor(ms))}`);
  return db;
}
