/**
 * Plugin-owned tables and migrations (#3132, design: docs/design/plugin-db.md).
 * The server process runs a plugin's own migration folder on core's connection, one ledger per plugin
 * (`__plugin_<name>_migrations`), and records who owns which table in `plugin_tables`. Nothing is ever dropped.
 * The stdio MCP process never migrates: it only checks the ledger and answers "plugin db not migrated".
 */
import type { Database } from 'bun:sqlite';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import type { UnifiedDbManifest } from './db-manifest.ts';
import { runPluginWithErrorContainment } from './error-containment.ts';
import { isContainedPluginPath } from './path-containment.ts';
import { refuseStatement, splitStatements } from './plugin-db-check.ts';
import type { UnifiedPluginStatus } from './unified-loader.ts';

/** `migrate: true` only from src/server.ts. The MCP runtime passes `false`, so its hot-reload init() cannot migrate. */
export interface PluginDbContext { sqlite: Database; migrate: boolean }
export interface PluginDbTarget { manifest: { name: string; db?: UnifiedDbManifest }; dir: string }
export const PLUGIN_DB_NOT_MIGRATED = 'plugin db not migrated';
/** What a plugin that needs the local database answers in the stdio process while it proxies through ORACLE_API. */
export const PLUGIN_DB_PROXY_MODE = 'plugin needs the local database, which this MCP process never opens while it proxies through ORACLE_API: call the server over HTTP, or run the MCP without ORACLE_API';

/** Core tables a plugin may adopt in place: the features that move out of core (forum, fleet-log, oracle-dig, schedule, export, memory tiers). trace_log is NOT adoptable (#3374): host.traces owns plugin writes to it (created_by is set only there). */
export const ADOPTABLE_TABLES: ReadonlySet<string> = new Set([
  'forum_threads', 'forum_messages', 'fleet_messages', 'fleet_ingest_cursor',
  'oracle_findings', 'oracle_finding_evidence', 'schedule', 'export_jobs', 'oracle_memories',
]);

const blocked = new WeakMap<object, string>();
const withoutLocalDb = new WeakSet<object>(); // plugins loaded by a process that must not open the local database (ORACLE_API proxy mode)
/** The `host.needs` members that read or write core's SQLite file. */
const DB_NEEDS = ['db', 'documents', 'entities', 'audit', 'settings', 'menu', 'auth', 'indexing'];
export const pluginNeedsLocalDb = (manifest: { db?: unknown; host?: { needs?: string[] } }): boolean =>
  !!manifest.db || (manifest.host?.needs ?? []).some((need) => DB_NEEDS.some((member) => need === member || need.startsWith(`${member}.`)));
/** True when the process that loaded `plugin` never opens the local database: `ctx.config` then skips the saved plugin_state read. */
export const pluginHasNoLocalDb = (plugin: object): boolean => withoutLocalDb.has(plugin);
export const pluginLedgerTable = (name: string): string => `__plugin_${name.replaceAll('-', '_')}_migrations`;

/** A degraded plugin's routes and tools answer this instead of running against a half-built schema. */
export function pluginDbBlock(plugin: object, source: string): { ok: false; status: number; error: string } | undefined {
  const error = blocked.get(plugin);
  return error && source !== 'init' && source !== 'destroy' ? { ok: false, status: 503, error } : undefined;
}

function migrationsFolder(plugin: PluginDbTarget, db: UnifiedDbManifest): string {
  const folder = resolve(plugin.dir, db.migrations);
  if (!existsSync(join(folder, 'meta', '_journal.json'))) throw new Error(`db.migrations has no meta/_journal.json: ${db.migrations}`);
  if (!isContainedPluginPath(plugin.dir, folder)) throw new Error('db.migrations escapes the plugin directory');
  return folder;
}

function journalTags(folder: string): string[] {
  return (JSON.parse(readFileSync(join(folder, 'meta', '_journal.json'), 'utf8')).entries as Array<{ tag: string }>).map((entry) => entry.tag);
}

function ledgerComplete(sqlite: Database, plugin: PluginDbTarget, db: UnifiedDbManifest): boolean {
  try {
    const total = journalTags(migrationsFolder(plugin, db)).length;
    const row = sqlite.prepare(`SELECT count(*) AS n FROM "${pluginLedgerTable(plugin.manifest.name)}"`).get() as { n: number };
    return row.n >= total;
  } catch { return false; }
}

/**
 * Read-only: is this plugin's ledger complete? Marks it blocked when not. Used at load, in both processes.
 * `unavailable` is the stdio process in ORACLE_API proxy mode: it never opens the local database, so a plugin that needs it
 * is blocked with that message (a clear error from every tool, route and call, no init) and the others never read it.
 */
export function checkPluginDb(plugin: PluginDbTarget, ctx: PluginDbContext | undefined, unavailable?: string): UnifiedPluginStatus {
  const { name, db } = plugin.manifest;
  if (unavailable) {
    withoutLocalDb.add(plugin);
    if (!pluginNeedsLocalDb(plugin.manifest)) { blocked.delete(plugin); return { name, status: 'ok' }; }
    blocked.set(plugin, unavailable);
    return { name, status: 'degraded', error: unavailable };
  }
  withoutLocalDb.delete(plugin);
  if (!db || !ctx || ledgerComplete(ctx.sqlite, plugin, db)) { blocked.delete(plugin); return { name, status: 'ok' }; }
  blocked.set(plugin, PLUGIN_DB_NOT_MIGRATED);
  return { name, status: 'degraded', error: PLUGIN_DB_NOT_MIGRATED };
}

function assertClaimable(sqlite: Database, plugin: string, db: UnifiedDbManifest): void {
  if (!sqlite.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'plugin_tables'`).get()) throw new Error('core table plugin_tables is missing (core migration 0049)');
  const owner = sqlite.prepare('SELECT plugin FROM plugin_tables WHERE table_name = ?');
  const exists = sqlite.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`);
  for (const table of db.adopts ?? []) {
    if (!ADOPTABLE_TABLES.has(table)) throw new Error(`db.adopts "${table}" is not a core table a plugin may adopt`);
    if (!exists.get(table)) throw new Error(`db.adopts "${table}" does not exist in core's schema`);
  }
  for (const table of db.tables) {
    const row = owner.get(table) as { plugin: string } | null;
    if (row && row.plugin !== plugin) throw new Error(`table "${table}" is owned by plugin "${row.plugin}"`);
  }
}

function assertStatements(sqlite: Database, folder: string, db: UnifiedDbManifest): void {
  const owned = new Set(db.tables.map((table) => table.toLowerCase()));
  const lookup = sqlite.prepare('SELECT tbl_name FROM sqlite_master WHERE name = ?');
  const tableOf = (object: string) => (lookup.get(object) as { tbl_name: string } | null)?.tbl_name.toLowerCase();
  const tags = journalTags(folder);
  readMigrationFiles({ migrationsFolder: folder }).forEach((file, index) => {
    for (const statement of file.sql.flatMap(splitStatements)) {
      const reason = refuseStatement(statement, owned, tableOf);
      if (reason) throw new Error(`migration ${tags[index]}.sql refused: ${reason}`);
    }
  });
}

function runPluginMigrations(plugin: PluginDbTarget, sqlite: Database): void {
  const { name, db } = plugin.manifest;
  if (!db) return;
  const folder = migrationsFolder(plugin, db);
  assertClaimable(sqlite, name, db);
  assertStatements(sqlite, folder, db);
  migrate(drizzle(sqlite), { migrationsFolder: folder, migrationsTable: pluginLedgerTable(name) });
  const claim = sqlite.prepare('INSERT OR IGNORE INTO plugin_tables (table_name, plugin, adopted_at) VALUES (?, ?, ?)');
  sqlite.transaction(() => { for (const table of db.tables) claim.run(table, name, Date.now()); })();
}

/** Runs the plugin's migrations (server only). Returns true when the plugin is blocked and must not run its `init`. */
export async function migratePluginDb(plugin: PluginDbTarget, options: { db?: PluginDbContext; warn?: (message: string) => void }, statuses: Map<string, UnifiedPluginStatus>): Promise<boolean> {
  const { name, db } = plugin.manifest;
  if (!options.db) return blocked.has(plugin); // no database context: only a plugin blocked for want of the local database stops here
  if (!db) return false;
  if (options.db.migrate) {
    const result = await runPluginWithErrorContainment({ plugin: name, phase: 'init' }, () => runPluginMigrations(plugin, options.db!.sqlite));
    if (result.ok) { blocked.delete(plugin); statuses.set(name, { name, status: 'ok' }); }
    else { blocked.set(plugin, PLUGIN_DB_NOT_MIGRATED); statuses.set(name, { name, status: 'degraded', error: result.error }); }
    if (!result.ok) options.warn?.(`[unified-plugin] ${name}.db failed: ${result.error}`);
  }
  return blocked.has(plugin);
}
