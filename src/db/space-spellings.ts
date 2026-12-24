/**
 * The stored spellings of each space id (#3388). Since the one-spelling rule (src/middleware/space-id.ts) every writer
 * stores the lowercased id, but an earlier build stored whatever case the request carried: rows of `Blue` next to rows of
 * `blue`. Those rows are not moved; their space reads them through this list instead.
 *
 * Read once per database handle (a read that failed part-way is not kept): after the rule no writer adds a spelling, so the list only matters for what was already
 * there when the process opened the database. Source: every table with a `tenant_id` column (an index that leads with it
 * is walked one seek per distinct id; a table with none is read once) and the tenants table. Settings keys are not a
 * source: a setting saved under another case of the id is not carried over (it may hold a password hash or a vault repo).
 */
import type { Database } from 'bun:sqlite';
import { inArray, eq, type SQL } from 'drizzle-orm';
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core';
import { canonicalSpaceId, spaceSpellings } from '../middleware/space-id.ts';

type Handle = Pick<Database, 'prepare'>;
type Spellings = Map<string, string[]>;

const byHandle = new WeakMap<object, Spellings>();
const ident = (name: string) => `"${name.replace(/"/g, '""')}"`;

function tablesWithTenantId(sqlite: Handle): string[] {
  const tables = sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as Array<{ name: string }>;
  return tables.map((row) => row.name).filter((name) => {
    try { return (sqlite.prepare(`PRAGMA table_info(${ident(name)})`).all() as Array<{ name: string }>).some((column) => column.name === 'tenant_id'); } catch { return false; }
  });
}

function leadingIndex(sqlite: Handle, table: string): string | undefined {
  const indexes = sqlite.prepare(`PRAGMA index_list(${ident(table)})`).all() as Array<{ name: string; partial: number }>;
  return indexes.find((index) => !index.partial
    && (sqlite.prepare(`PRAGMA index_info(${ident(index.name)})`).all() as Array<{ seqno: number; name: string | null }>).some((column) => column.seqno === 0 && column.name === 'tenant_id'))?.name;
}

/** Each distinct `tenant_id` stored in `table`, as stored. */
export function distinctTenantIds(sqlite: Handle, table: string): string[] {
  const index = leadingIndex(sqlite, table);
  if (!index) return (sqlite.prepare(`SELECT DISTINCT tenant_id AS id FROM ${ident(table)} WHERE tenant_id IS NOT NULL`).all() as Array<{ id: string }>).map((row) => row.id);
  const next = sqlite.prepare(`SELECT MIN(tenant_id) AS id FROM ${ident(table)} INDEXED BY ${ident(index)} WHERE tenant_id > ?`);
  const ids: string[] = [];
  for (let after = ''; ;) {
    const row = next.get(after) as { id: string | null } | null;
    if (typeof row?.id !== 'string' || !row.id) break;
    ids.push(row.id);
    after = row.id;
  }
  return ids;
}

function readSpellings(sqlite: Handle): { spellings: Spellings; complete: boolean } {
  let complete = true;
  const found = new Map<string, Set<string>>();
  const note = (id: unknown) => {
    if (typeof id !== 'string' || !id) return;
    const canonical = canonicalSpaceId(id);
    if (canonical === id) return;
    if (!found.has(canonical)) found.set(canonical, new Set());
    found.get(canonical)!.add(id);
  };
  let tables: string[] = [];
  try { tables = tablesWithTenantId(sqlite); } catch { complete = false; /* unreadable now (busy, closed): read again next time */ }
  for (const table of tables) {
    try { distinctTenantIds(sqlite, table).forEach(note); } catch { complete = false; /* a table this handle cannot read now is read again next time */ }
  }
  try { (sqlite.prepare('SELECT id FROM tenants').all() as Array<{ id: string }>).forEach((row) => note(row.id)); } catch (error) {
    if (!/no such table/i.test(String(error))) complete = false; // no table yet is a full answer; any other failure is not
  }
  const spellings = new Map([...found].map(([canonical, spellings]) => [canonical, [...spellings].sort()]));
  return { spellings, complete };
}

/** Stored spellings of `canonicalId` other than itself, e.g. `['Blue', 'BLUE']` for `blue`; almost always none. */
export function legacySpellingsIn(sqlite: Handle, canonicalId: string): string[] {
  let spellings = byHandle.get(sqlite);
  if (!spellings) {
    const read = readSpellings(sqlite);
    spellings = read.spellings;
    if (read.complete) byHandle.set(sqlite, spellings); // a read that failed part-way is not kept: old rows would stay hidden until restart
  }
  return spellings.get(canonicalId) ?? [];
}

/** Forget what was read for this handle (tests that plant an old row after the first read). */
export function forgetSpaceSpellings(sqlite: Handle): void {
  byHandle.delete(sqlite);
}

/** drizzle: the column is this space, under the canonical id or a spelling an earlier build stored. */
export function spaceIs(column: SQLiteColumn, id: string): SQL {
  const spellings = spaceSpellings(id);
  return spellings.length === 1 ? eq(column, spellings[0]) : inArray(column, spellings);
}
