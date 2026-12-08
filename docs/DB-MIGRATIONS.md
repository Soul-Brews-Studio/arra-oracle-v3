# Database migration workflow

Arra uses Drizzle as the source of truth for managed SQLite tables.
Schema changes must flow through `src/db/schema.ts`, generated migrations in
`src/db/migrations/`, and the Drizzle config in `drizzle.config.ts`.

## Configuration

`drizzle.config.ts` is the canonical drizzle-kit config:

- `schema`: `./src/db/drizzle-schema.ts` (CLI barrel; excludes FTS5 virtual tables)
- `out`: `./src/db/migrations`
- `dialect`: `sqlite`
- DB path: `ORACLE_DB_PATH`, or `${ORACLE_DATA_DIR}/oracle.db`, or
  `~/.oracle/oracle.db`
- `tablesFilter`: managed app tables only; FTS5 support stays in migrations.

## Change workflow

1. Edit `src/db/schema.ts` with Drizzle ORM table/index definitions, then export managed non-FTS tables through `src/db/drizzle-schema.ts`.
2. Generate a migration:

   ```bash
   bun db:generate
   ```

   Use a descriptive name when helpful:

   ```bash
   bun run db:generate -- --name add_example_column
   ```

3. Review the generated SQL before commit. It must be safe for an existing DB
   and a fresh DB. Do not add runtime raw SQL in `src/db/*` or `src/storage/*`.
4. Keep generated files reviewable. If a generated snapshot is huge, minify the
   JSON snapshot after generation; drizzle-kit reads valid JSON either way.
5. Verify a fresh DB can be created from the current schema:

   ```bash
   tmp=$(mktemp -d /tmp/arra-db-push-XXXXXX)
   ORACLE_DATA_DIR="$tmp" ORACLE_DB_PATH="$tmp/oracle.db" bun db:push
   ```

6. Verify committed SQL migrations can replay from empty state:

   ```bash
   tmp=$(mktemp -d /tmp/arra-db-migrate-XXXXXX)
   ORACLE_DATA_DIR="$tmp" ORACLE_DB_PATH="$tmp/oracle.db" bun db:migrate
   ```

7. Run the normal gates before opening a PR:

   ```bash
   bun run build
   bun test --isolate tests/storage/
   ```

## Snapshot alignment migrations

Migrations `0008` through `0017` existed as SQL before matching Drizzle snapshot
metadata was committed. Migration `0018_volatile_jimmy_woo.sql` is therefore a
no-op alignment migration: its snapshot records the current schema so future
`bun db:generate` runs diff from the right baseline, while `SELECT 1;` keeps the
CLI migrator happy on fresh replay.

## Plugin-owned tables (#3132)

A plugin with its own tables brings its own migrations; they do not go in `src/db/migrations/`.
Design and rules: `docs/design/plugin-db.md`.

1. Add a `db` block to `plugin.json`:

   ```json
   "db": { "migrations": "./migrations", "tables": ["notes_box_items"] }
   ```

   A new table is named `<plugin>_*` (hyphens become `_`). To take over a table core already has, list it in
   `tables` and in `adopts` (only the tables in `ADOPTABLE_TABLES`, `src/plugins/plugin-db.ts`).
2. Write the folder in drizzle's layout: `NNNN_name.sql` files and `meta/_journal.json` (hand-written, or
   `drizzle-kit generate` with the plugin's own config and `ORACLE_DB_PATH` pointing at a temp file).
3. Only the HTTP server migrates, at boot and on hot reload, before the plugin's `lifecycle.init`. The stdio MCP
   process only checks the ledger.
4. A migration may create, alter and index the plugin's own tables. `DROP TABLE`, `DROP COLUMN`, `RENAME TO`
   and any statement on a table outside `db.tables` are refused, and the plugin is `degraded` (its routes answer
   503). Dropping is a human act: write a `docs/RETIRED.md` row with a restore command.
5. Adoption: write `0000_adopt.sql` with the exact core DDL as `CREATE TABLE IF NOT EXISTS` and
   `CREATE INDEX IF NOT EXISTS`. On a live DB it changes nothing and records itself; rows stay where they are.
   Core's old migrations are never edited.
6. Core's journal (`__drizzle_migrations`) is never touched by a plugin. Ledger: `__plugin_<name>_migrations`.
   Owner of each table: `plugin_tables` (core migration 0049).
7. Worked examples: forum (`arra-forum`) and fleet-log (`Soul-Brews-Studio/arra-fleet-log`, #3147). The second one shows
   the whole removal order: re-record the golden answers from core, adopt the tables in the plugin, then in ONE core
   change delete the routes and drop the schema exports AND the names from `drizzle.config.ts` `tablesFilter` (a name left
   in `tablesFilter` with no schema entry makes `bun db:push` propose `DROP TABLE`). Core's `0041_fleet_log.sql` and its
   journal entry stay; the plugin's `0000_adopt.sql` repeats the DDL with `IF NOT EXISTS`.
   `arra-export` (#3146) is the exception: `export_jobs` keeps its drizzle schema (`src/db/export-schema.ts`) and its `tablesFilter`
   name in core, because `introspectDrizzleTables` (the CLI backup, `tools/export-app`, and the plugin's table list) reads every
   drizzle table; only the routes, page and tests left. Nothing for `bun db:push` to propose.

`bun db:generate` note: `meta/` holds snapshots only up to 0030, so a plain `bun db:generate` today emits a
124-line diff that recreates the schema (checked 2026-12-08, #3132). Do not treat "empty diff" as a gate until a
fresh snapshot baseline is committed.
