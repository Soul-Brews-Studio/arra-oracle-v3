# Database migration workflow

Arra uses Drizzle as the source of truth for managed SQLite tables.
Schema changes must flow through `src/db/schema.ts`, generated migrations in
`src/db/migrations/`, and the Drizzle config in `drizzle.config.ts`.

## Configuration

`drizzle.config.ts` is the canonical drizzle-kit config:

- `schema`: `./src/db/drizzle-schema.ts` (CLI barrel; excludes FTS5 virtual tables)
- `out`: `./src/db/migrations`
- `dialect`: `sqlite`
- DB path: only a scratch file named in `ORACLE_DB_PATH` and inside the temp folder. `push`, `migrate`, `pull` and `studio` are
  refused without it, and for every other place (`src/db/drizzle-guard.ts`)
- `tablesFilter`: managed app tables only; FTS5 support stays in migrations.

## Change workflow

The server applies the committed migrations to its own database when it starts. Nothing else changes a live schema.
**`drizzle-kit push` is not a migration step**: it makes a database look like the schema file and proposes `DROP TABLE` for what it does
not know. It is for a scratch database only.

1. Edit `src/db/schema.ts` (or the other `src/db/*schema.ts` files). Export a new table through `src/db/drizzle-schema.ts` and
   name it in `tablesFilter`. `tests/build/drizzle-tables-filter.test.ts` compares the schema files, that export, `tablesFilter`
   and the tables the migrations make.
2. Add the migration: `src/db/migrations/<next number>_<name>.sql` and its entry in `meta/_journal.json`. Additive SQL only.
   `bun db:generate -- --name <name>` can draft it, but the snapshots stop at 0030, so today the draft recreates the whole
   schema and drops the tables of the forum and schedule plugins (see the end of this page). It also adds itself to the journal, and
   the next server start from that folder runs it. Keep only the lines of your change, before you start a server.
   `tests/build/migrations-add-only.test.ts` refuses a migration that drops, renames or remakes a table or a column, or deletes rows.
3. Review the SQL before commit. It must be safe for an existing DB and a fresh DB. Do not add runtime raw SQL in `src/db/*` or
   `src/storage/*`.
4. Check that the migrations replay from empty: `bun test --isolate tests/unit/db/ tests/build/drizzle`.
5. Run the normal gates before opening a PR:

   ```bash
   bun run build
   bun test --isolate tests/storage/
   ```

To try something by hand, name a scratch file in the temp folder (from the repo: an installed `arra-cli` may be older):

```bash
ORACLE_DB_PATH="$(mktemp -d)/oracle.db" bun cli/src/cli.ts migrate      # runs drizzle-kit push
```

There is no short command for `push`, `migrate`, `pull` or `studio`; only `db:generate` is left in `package.json`.

**The guard stops accidents, not someone who types these.** Three ways past it are known. Do not use them:

1. `drizzle-kit push --url=<file> --dialect=... --schema=...`. With these flags drizzle-kit never reads `drizzle.config.ts`, so
   the guard is not asked and the command reaches **any** database, the live one too. Never pass `--url`.
2. A hard link in the temp folder to a database outside the two standard data folders.
3. `TMPDIR` set to a data folder: everything in it then counts as scratch.

## Snapshot alignment migrations

Migrations `0008` through `0017` existed as SQL before matching Drizzle snapshot
metadata was committed. Migration `0018_volatile_jimmy_woo.sql` is therefore a
no-op alignment migration: its snapshot recorded the schema of that time, and
`SELECT 1;` keeps the CLI migrator happy on fresh replay. Later migrations have
no snapshots after 0030, so `bun db:generate` has no right baseline today.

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
   in `tablesFilter` with no schema entry makes `drizzle-kit push` propose `DROP TABLE`). Core's `0041_fleet_log.sql` and its
   journal entry stay; the plugin's `0000_adopt.sql` repeats the DDL with `IF NOT EXISTS`.
   `arra-export` (#3146) is the exception: `export_jobs` keeps its drizzle schema (`src/db/export-schema.ts`) and its `tablesFilter`
   name in core, because `introspectDrizzleTables` (the CLI backup, `tools/export-app`, and the plugin's table list) reads every
   drizzle table; only the routes, page and tests left. Nothing for `drizzle-kit push` to propose.

`bun db:generate` note: `meta/` holds snapshots only up to 0030, so a plain `bun db:generate` today emits a
124-line diff that recreates the schema (checked 2026-12-08, #3132) and drops tables that left it for a plugin (#3480). Do not treat "empty diff" as a gate until a
fresh snapshot baseline is committed.
