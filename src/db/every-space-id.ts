/**
 * Every space id this database holds anywhere (#3388): the `tenants` table plus each `tenant_id` of every table that has
 * such a column (documents, traces, member tokens, and whatever a later migration or a plugin adds). Lowercased, `default`
 * included when stored. STRICT: a table that cannot be read throws, so a caller that asks "is there any other space"
 * never takes a failed read for "no". Only a database with no `tenants` table at all (a bare test database) is a full answer.
 */
import type { Database } from 'bun:sqlite';
import { distinctTenantIds } from './space-spellings.ts';

type Handle = Pick<Database, 'prepare'>;
const ident = (name: string) => `"${name.replace(/"/g, '""')}"`;

export function everySpaceIdStored(sqlite: Handle): Set<string> {
  const out = new Set<string>();
  const note = (id: unknown) => { if (typeof id === 'string' && id.trim()) out.add(id.trim().toLowerCase()); };
  const tables = (sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as Array<{ name: string }>).map((row) => row.name);
  if (tables.includes('tenants')) (sqlite.prepare('SELECT id FROM tenants').all() as Array<{ id: unknown }>).forEach((row) => note(row.id));
  for (const table of tables) {
    const columns = sqlite.prepare(`PRAGMA table_info(${ident(table)})`).all() as Array<{ name: string }>;
    if (columns.some((column) => column.name === 'tenant_id')) distinctTenantIds(sqlite, table).forEach(note);
  }
  return out;
}
