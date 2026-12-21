/** A consistent copy of a live SQLite file (#3353): VACUUM INTO from a read-only connection. Never touches the source. */
import { Database } from 'bun:sqlite';

/** Row count per table. A table that cannot be counted (a virtual table whose module is missing) is -1 on both sides. */
export function rowCounts(dbPath: string): Record<string, number> {
  const db = new Database(dbPath, { readonly: true });
  try {
    const tables = db.query("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as Array<{ name: string }>;
    const out: Record<string, number> = {};
    for (const { name } of tables) {
      try { out[name] = (db.query(`SELECT count(*) AS n FROM "${name.replace(/"/g, '""')}"`).get() as { n: number }).n; } catch { out[name] = -1; }
    }
    return out;
  } finally { db.close(); }
}

/** Copy `src` to a new file `dest`: committed rows only, a snapshot even while a writer holds a transaction open. */
export function vacuumInto(src: string, dest: string): void {
  const db = new Database(src, { readonly: true });
  try { db.query('VACUUM INTO ?').run(dest); } finally { db.close(); }
}

/** PRAGMA integrity_check on a read-only open; returns 'ok' or the first complaint. */
export function integrityCheck(dbPath: string): string {
  const db = new Database(dbPath, { readonly: true });
  try { return String((db.query('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check); } finally { db.close(); }
}
