/**
 * What a restore takes back (#3456): for every table, the rows the database has and the backup does not, and the other way
 * round, per space. A changed row is in both lists. Compared row by row, so nothing depends on dates or counters.
 */
import type { Database } from 'bun:sqlite';
import { NO_SPACE, type TableCount } from './counts.ts';

const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;

/** Ordinary tables, and the stored text of the full-text ones; not the index structures SQLite keeps for them. */
function tables(sqlite: Database): string[] {
  const all = sqlite.query("SELECT name, sql LIKE 'create virtual table%' AS virtual FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as Array<{ name: string; virtual: number }>;
  const indexes = new Set(all.filter((t) => t.virtual).flatMap((t) => ['data', 'idx', 'docsize', 'config'].map((part) => `${t.name}_${part}`)));
  return all.filter((t) => !t.virtual && !indexes.has(t.name)).map((t) => t.name);
}
const columnsOf = (sqlite: Database, table: string) =>
  (sqlite.query(`PRAGMA table_info(${quoted(table)})`).all() as Array<{ name: string }>).map((column) => column.name);

function* rows(sqlite: Database, table: string, columns: string[]): Generator<{ space: string; hash: string }> {
  const statement = sqlite.prepare(`SELECT ${columns.map(quoted).join(', ')} FROM ${quoted(table)}`);
  try {
    for (const row of statement.iterate() as Iterable<Record<string, unknown>>) yield { space: String(row.tenant_id ?? NO_SPACE), hash: String(Bun.hash(JSON.stringify(row))) };
  } finally { statement.finalize(); }
}

export function changedSince(now: Database, backup: Database): { only: TableCount[]; back: TableCount[] } {
  const only: TableCount[] = [], back: TableCount[] = [];
  const known = new Set(tables(backup));
  for (const table of new Set([...tables(now), ...known])) {
    const here = columnsOf(now, table), there = known.has(table) ? columnsOf(backup, table) : [];
    // A full-text row gets a new rowid when it is written again: only its text counts.
    const shared = (here.length && there.length ? here.filter((c) => there.includes(c)) : here.length ? here : there)
      .filter((c) => !(table.endsWith('_fts_content') && c === 'id')).sort();
    const old = new Map<string, number>();
    if (there.length > 0) for (const { space, hash } of rows(backup, table, shared)) old.set(`${space}\n${hash}`, (old.get(`${space}\n${hash}`) ?? 0) + 1);
    const added = new Map<string, number>();
    if (here.length > 0) {
      for (const { space, hash } of rows(now, table, shared)) {
        const key = `${space}\n${hash}`, left = old.get(key) ?? 0;
        if (left > 0) old.set(key, left - 1); else added.set(space, (added.get(space) ?? 0) + 1);
      }
    }
    const missing = new Map<string, number>();
    for (const [key, n] of old) if (n > 0) missing.set(key.split('\n')[0]!, (missing.get(key.split('\n')[0]!) ?? 0) + n);
    for (const [space, n] of [...added].sort()) only.push({ table, space, rows: n });
    for (const [space, n] of [...missing].sort()) back.push({ table, space, rows: n });
  }
  return { only, back };
}
