-- Who owns a table (#3132). A plugin that brings its own migrations (plugin.json `db`) claims its tables here;
-- a table has exactly one owner. Hand-written like 0040: idempotent, and no meta snapshot (the journal tail has none since 0030).
CREATE TABLE IF NOT EXISTS plugin_tables (
  table_name TEXT PRIMARY KEY NOT NULL,
  plugin TEXT NOT NULL,
  adopted_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_plugin_tables_plugin ON plugin_tables (plugin);
