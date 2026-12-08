# Plugin-owned tables and migrations (#3132)

A plugin can own tables. Core runs the plugin's own migration folder at load, records it in a per-plugin ledger,
and never drops anything. Code: `src/plugins/plugin-db.ts` (runner), `plugin-db-check.ts` (statement check),
`db-manifest.ts` (manifest block). Core table: `plugin_tables` (migration 0049).

## Manifest

```json
"db": { "migrations": "./migrations", "tables": ["forum_threads", "forum_messages"], "adopts": ["forum_threads", "forum_messages"] }
```

- `migrations`: relative folder inside the plugin, drizzle layout (`NNNN_name.sql` + `meta/_journal.json`).
- `tables`: every table the plugin owns. A new table is named `<plugin>_*`; an adopted one keeps its name.
- `adopts`: a subset of `tables` that core already has. Only names in `ADOPTABLE_TABLES` (plugin-db.ts) may be adopted.

## Ledger and owner

- Ledger `__plugin_<name>_migrations` (hyphens become `_`), made by drizzle's `migrationsTable` option. Core's
  `__drizzle_migrations` is never touched: drizzle only compares the newest `created_at`, so two folders cannot share one.
- Owner: `plugin_tables(table_name PK, plugin, adopted_at)`. One owner per table; a second plugin naming it is refused.
  The claim is written after the migration succeeded.

## Never drops

- Before anything runs, every statement of every file is checked (`refuseStatement`): CREATE / ALTER ADD / INDEX /
  TRIGGER / INSERT / UPDATE / DELETE on tables in `db.tables` only. `DROP TABLE`, `DROP VIEW`, `DROP COLUMN`,
  `RENAME TO`, PRAGMA, ATTACH, and any statement on another table are refused by name. `DROP INDEX` and
  `DROP TRIGGER` are allowed on the plugin's own objects.
- Uninstall moves the folder; tables, rows, ledger and owner rows stay. A reinstall finds them again.
- Failure (refused or SQL error): drizzle rolls the plugin's migrations back, `plugin:error` is emitted, the plugin
  is `degraded`, its routes and tools answer 503 `{ ok: false, error: "plugin db not migrated" }`, its `init` does
  not run, and core keeps booting.

## Adoption (forum is the model; fleet-log is the second)

`0000_adopt.sql` is core's exact DDL with `IF NOT EXISTS`. On the live DB it changes nothing and records itself;
on a fresh DB the tables already exist because core's old migrations are never edited. The owner rows are what changes.
`arra-fleet-log` (#3147) adopts `fleet_messages` and `fleet_ingest_cursor` the same way: both were empty on the live DB, so
only the ledger table and the two owner rows are new. It reads and writes them through `ctx.host.db` and the tenant through
`ctx.host.tenant`; core has no schema entry, no route and no import of them any more.
`arra-export` (#3146) adopts `export_jobs` the same way (reads through `ctx.host.db`, writes it under `host.write: ["db"]`); core keeps
its drizzle schema entry because the backup introspection lists every drizzle table, and has no route or import of it.

## Two processes

- HTTP server: `src/server.ts` passes `db: { sqlite, migrate: true }` to the loader and the watcher.
- stdio MCP: `src/mcp/plugin-runtime.ts` passes `migrate: false`. Its hot-reload `init()` cannot migrate; a plugin
  whose ledger has fewer rows than its journal answers "plugin db not migrated".
- A loader called without `db` (CLI, tests) neither migrates nor guards.

## Not done here

Per-tenant databases (only the default connection is migrated), Cloudflare D1, handler access to the handle (#3133).
