/**
 * Two readings of the database, in one shape (#3480):
 *  - migrated(): every migration applied to an empty temp file by the server's own runner, then read with pragmas;
 *  - declared(): what the tables exported by src/db/drizzle-schema.ts (the drizzle-kit barrel) declare.
 * Triggers, checks and the FTS5 table are migration-only by design and are not compared.
 */
import { Database } from 'bun:sqlite';
import { getTableName, is, isTable, SQL } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { getTableConfig, SQLiteSyncDialect, type SQLiteColumn, type SQLiteTable } from 'drizzle-orm/sqlite-core';
import * as barrel from '@/db/drizzle-schema.ts';
import * as schema from '@/db/schema.ts';
import { initializeDrizzleSqlite } from '@/storage/drizzle-sqlite.ts';

export type Table = {
  columns: Record<string, { type: string; notNull: boolean; default: string | null; primaryKey: number }>;
  foreignKeys: string[];
  indexes: Record<string, { unique: boolean; on: string; where: string | null }>;
};
export type Shape = Record<string, Table>;

/**
 * Tables the migrations make that drizzle does not manage (not in tablesFilter, so drizzle-kit leaves them alone).
 * Besides these: FTS5 (oracle_fts and its shadow tables) and SQLite's and drizzle's own tables.
 */
const NOT_MANAGED = [
  'fleet_ingest_cursor', 'fleet_messages', // the fleet-log plugin's (#3147)
  'forum_messages', 'forum_threads', // the forum plugin's
  'oracle_finding_evidence', 'oracle_findings', // migration 0040
  'schedule', // the schedule plugin's
];
const INTERNAL = /^(sqlite_|__drizzle_|oracle_fts($|_))/;

// One index is excused, by name: MIGRATION_ONLY_INDEXES below. drizzle-kit push recreates idx_trace_owned_session and idx_indexing_jobs_pending, _next and
// _error although both sides hold the same index (a drizzle-kit quirk); this comparison does not use drizzle-kit.

/** One spelling for SQL written by hand, by drizzle-kit and by drizzle: no quotes, table prefixes or spacing. */
const plain = (text: string) => text.replace(/[`"]/g, '').replace(/\s+/g, ' ').replace(/\s*([(),=])\s*/g, '$1').trim().toLowerCase();
const fk = (from: string[], table: string, to: string[], onDelete?: string, onUpdate?: string) =>
  `(${from.join(',')}) -> ${table}(${to.join(',')}) on delete ${(onDelete ?? 'no action').toLowerCase()} on update ${(onUpdate ?? 'no action').toLowerCase()}`;

export function migrated(file: string): Shape {
  const sqlite = new Database(file);
  initializeDrizzleSqlite(drizzle(sqlite, { schema }), sqlite);
  const all = <T>(text: string, ...args: string[]) => sqlite.query(text).all(...args) as T[];
  const shape: Shape = {};
  for (const { name } of all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'")) {
    if (INTERNAL.test(name) || NOT_MANAGED.includes(name)) continue;
    const table: Table = { columns: {}, foreignKeys: [], indexes: {} };
    for (const c of all<{ name: string; type: string; notnull: number; dflt_value: string | null; pk: number }>('SELECT * FROM pragma_table_info(?)', name)) {
      table.columns[c.name] = { type: c.type.toLowerCase(), notNull: c.notnull === 1, default: c.dflt_value, primaryKey: c.pk };
    }
    type Fk = { id: number; table: string; from: string; to: string; on_delete: string; on_update: string };
    const rows = all<Fk>('SELECT * FROM pragma_foreign_key_list(?) ORDER BY id, seq', name);
    for (const id of new Set(rows.map((r) => r.id))) {
      const key = rows.filter((r) => r.id === id);
      table.foreignKeys.push(fk(key.map((r) => r.from), key[0].table, key.map((r) => r.to), key[0].on_delete, key[0].on_update));
    }
    for (const i of all<{ name: string; unique: number; origin: string }>('SELECT * FROM pragma_index_list(?)', name)) {
      if (i.origin === 'pk') continue; // compared as the columns' primaryKey
      const sql = (sqlite.query('SELECT sql FROM sqlite_master WHERE name = ?').get(i.name) as { sql: string | null }).sql;
      // An inline UNIQUE has no SQL of its own: read its columns. Otherwise the SQL holds expressions and WHERE.
      const [, on, where] = sql ? plain(sql).match(/ on [^(]+\((.*?)\)(?: ?where (.*?))?;?$/)! : [];
      const columns = () => all<{ name: string }>('SELECT name FROM pragma_index_info(?)', i.name).map((c) => c.name).join(',');
      table.indexes[i.name] = { unique: i.unique === 1, on: on ?? columns(), where: where ?? null };
    }
    table.foreignKeys.sort();
    shape[name] = table;
  }
  sqlite.close();
  return shape;
}

const dialect = new SQLiteSyncDialect();
const render = (value: SQL) => dialect.sqlToQuery(value).sql;

function defaultText(value: unknown): string | null {
  if (value === undefined) return null;
  if (is(value, SQL)) return render(value).replace(/^\((.*)\)$/, '$1');
  return typeof value === 'string' ? `'${value.replaceAll("'", "''")}'` : String(value);
}

export function declared(): Shape {
  const shape: Shape = {};
  for (const exported of Object.values(barrel).filter((v) => isTable(v)) as SQLiteTable[]) {
    const config = getTableConfig(exported);
    const name = getTableName(exported);
    const primary = config.primaryKeys[0]?.columns ?? config.columns.filter((c) => c.primary);
    const table: Table = { columns: {}, foreignKeys: [], indexes: {} };
    for (const c of config.columns) {
      table.columns[c.name] = {
        type: c.getSQLType().toLowerCase(), notNull: c.notNull, default: defaultText(c.default),
        primaryKey: primary.findIndex((p) => p.name === c.name) + 1,
      };
      if (c.isUnique) table.indexes[c.uniqueName!] = { unique: true, on: c.name.toLowerCase(), where: null };
    }
    for (const key of config.foreignKeys) {
      const to = key.reference();
      table.foreignKeys.push(fk(to.columns.map((c) => c.name), getTableName(to.foreignTable), to.foreignColumns.map((c) => c.name), key.onDelete, key.onUpdate));
    }
    for (const { config: i } of config.indexes) {
      const on = i.columns.map((c) => (is(c, SQL) ? render(c) : (c as SQLiteColumn).name)).join(',');
      // drizzle renders a column inside SQL as "table"."column"; SQLite's own index SQL has the column alone.
      const bare = (text: string) => plain(text.replaceAll(`"${name}".`, ''));
      table.indexes[i.name] = { unique: i.unique, on: bare(on), where: i.where ? bare(render(i.where)) : null };
    }
    table.foreignKeys.sort();
    shape[name] = table;
  }
  return shape;
}

/**
 * Indexes that exist in the migrations only, as "table.index", with what the migrations must make. Each is taken out of the
 * comparison; everything else is still compared. menu_items_path_studio_unique (migration 0014): an expression index, which
 * drizzle-kit 0.31 push cannot emit.
 */
export const MIGRATION_ONLY_INDEXES: Record<string, Table['indexes'][string]> = {
  'menu_items.menu_items_path_studio_unique': { unique: true, on: "path,coalesce(studio,'')", where: null },
};

/** One part of every table, keyed by table name, so a failure names the table. */
export const part = <K extends keyof Table>(shape: Shape, key: K) =>
  Object.fromEntries(Object.entries(shape).map(([name, table]) => [name, table[key]]));

export const both = (file: string) => ({ migrations: migrated(file), schema: declared() });
