/** plugin.json `db` block (#3132): the plugin's own migrations and the tables it owns. See docs/design/plugin-db.md. */
export interface UnifiedDbManifest {
  /** Folder in drizzle's layout (`NNNN_name.sql` + `meta/_journal.json`), relative to the plugin directory. */
  migrations: string;
  /** Every table the plugin owns. New tables are named `<plugin>_*`; an adopted table keeps its core name. */
  tables: string[];
  /** Tables that already exist in core's history and now belong to the plugin. A subset of `tables`. */
  adopts?: string[];
}

export const DB_TABLE_RE = /^[a-z][a-z0-9_]*$/;

function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); }

function tableList(value: unknown, field: string): string[] {
  if (!Array.isArray(value)) throw new Error(`${field} must be an array of table names`);
  for (const name of value) {
    if (typeof name !== 'string' || !DB_TABLE_RE.test(name)) throw new Error(`${field} entries must match ${DB_TABLE_RE}, got: ${JSON.stringify(name)}`);
  }
  return value as string[];
}

/** A new (not adopted) table of plugin `my-plugin` must be called `my_plugin_*`, so it cannot shadow a core table. */
export function pluginTablePrefix(plugin: string): string { return `${plugin.replaceAll('-', '_')}_`; }

export function validateDbManifest(db: unknown, plugin: string): void {
  if (db === undefined) return;
  if (!isRecord(db)) throw new Error('db must be an object');
  const folder = db.migrations;
  if (typeof folder !== 'string' || !folder.trim()) throw new Error('db.migrations must be a path string');
  if (folder.startsWith('/') || folder.startsWith('\\') || /^[a-zA-Z]:/.test(folder) || folder.split(/[\\/]/).includes('..')) {
    throw new Error('db.migrations must be a relative path inside the plugin directory');
  }
  const tables = tableList(db.tables, 'db.tables');
  const adopts = db.adopts === undefined ? [] : tableList(db.adopts, 'db.adopts');
  if (new Set(tables).size !== tables.length) throw new Error('db.tables must not repeat a table');
  for (const name of adopts) if (!tables.includes(name)) throw new Error(`db.adopts "${name}" must also be listed in db.tables`);
  const prefix = pluginTablePrefix(plugin);
  for (const name of tables) {
    if (!adopts.includes(name) && !name.startsWith(prefix)) throw new Error(`db.tables "${name}" is not adopted, so it must be named ${prefix}*`);
  }
}
