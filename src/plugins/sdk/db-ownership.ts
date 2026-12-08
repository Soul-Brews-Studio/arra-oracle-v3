/**
 * The default write guard of `host.db` (#3133 on #3132): a plugin may write only tables it owns, as recorded in core's
 * `plugin_tables` (filled when its migrations ran, src/plugins/plugin-db.ts). The statement is read with the same checker
 * that vets a plugin's migration files (plugin-db-check.ts), so `INSERT`, `UPDATE`, `DELETE` on an owned table pass and
 * anything else is refused with the reason: a core table, another plugin's table, a statement it cannot place
 * (`WITH ... DELETE` is refused rather than guessed at), and every DROP or RENAME.
 */
import { refuseStatement, splitStatements } from '../plugin-db-check.ts';

type Rows = { all(...p: unknown[]): unknown[]; get(...p: unknown[]): unknown };
export type OwnershipConnection = { query(sql: string): Rows };

const TRANSACTION = /^(begin|commit|end|rollback|savepoint|release)\b/i;

export function ownedTables(conn: OwnershipConnection, plugin: string): Set<string> {
  try {
    return new Set((conn.query('SELECT table_name FROM plugin_tables WHERE plugin = ?').all(plugin) as Array<{ table_name: string }>).map((row) => row.table_name.toLowerCase()));
  } catch { return new Set(); } // no plugin_tables yet: the plugin owns nothing
}

/** Throws when `sql` writes a table `plugin` does not own. */
export function assertOwnsWrites(conn: OwnershipConnection, plugin: string, sql: string): void {
  const owned = ownedTables(conn, plugin);
  const lookup = conn.query('SELECT tbl_name FROM sqlite_master WHERE name = ?');
  const tableOf = (object: string) => (lookup.get(object) as { tbl_name: string } | null)?.tbl_name.toLowerCase();
  for (const statement of splitStatements(sql)) {
    if (TRANSACTION.test(statement)) continue;
    const reason = refuseStatement(statement, owned, tableOf);
    if (reason) throw new Error(`plugin ${plugin} may write only tables it owns (plugin_tables): ${reason}`);
  }
}
