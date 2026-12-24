/**
 * `SearchFilters` as SQL over `oracle_documents`, for the FTS queries, the vector post-filter and the pointer hits.
 * One builder, so a filter means the same thing on every leg of a search.
 */
import { sql, type SQL } from 'drizzle-orm';
import type { Database } from 'bun:sqlite';
import type { SearchFilters } from './filters.ts';
import { spaceSql } from '../middleware/space-id.ts';
import { whoSaidClauses } from './who-said.ts';
import { closedAmong, openRows } from '@/indexer/closed-notes.ts';

export interface FilterSql {
  /** ` AND ...` clauses (empty when nothing is asked), in the order of `params`. */
  sql: string;
  params: Array<string | number>;
}

const marks = (n: number): string => Array.from({ length: n }, () => '?').join(',');

/** A note's concepts are a JSON array in a text column; a malformed or missing one matches nothing instead of failing the query. */
function tagClause(a: string, tags: string[], all: boolean): string {
  const rows = `json_each(${a}.concepts) WHERE lower(CAST(value AS TEXT)) IN (${marks(tags.length)})`;
  return all
    ? `CASE WHEN json_valid(${a}.concepts) THEN (SELECT COUNT(DISTINCT lower(CAST(value AS TEXT))) FROM ${rows}) = ${tags.length} ELSE 0 END`
    : `CASE WHEN json_valid(${a}.concepts) THEN EXISTS (SELECT 1 FROM ${rows}) ELSE 0 END`;
}

/**
 * @param alias the table (or alias) the columns come from
 * @param skip  kinds the caller already filters itself
 */
export function filterSql(f: SearchFilters, alias = 'd', skip: { type?: boolean; project?: boolean } = {}): FilterSql {
  const clauses: string[] = [];
  const params: Array<string | number> = [];
  if (f.types.length && !skip.type) {
    clauses.push(f.types.length === 1 ? `${alias}.type = ?` : `${alias}.type IN (${marks(f.types.length)})`);
    params.push(...f.types);
  }
  if (f.projects.length && !skip.project) {
    clauses.push(`(${alias}.project IN (${marks(f.projects.length)}) OR ${alias}.project IS NULL)`);
    params.push(...f.projects);
  }
  if (f.orgs.length) {
    clauses.push(`(${f.orgs.map((org) => `substr(lower(${alias}.project), 1, ${org.length}) = ?`).join(' OR ')})`);
    params.push(...f.orgs);
  }
  if (f.tags.length) {
    clauses.push(tagClause(alias, f.tags, f.match === 'all'));
    params.push(...f.tags);
  }
  const who = whoSaidClauses(f, alias);
  clauses.push(...who.clauses);
  params.push(...who.params);
  return { sql: clauses.map((c) => ` AND ${c}`).join(''), params };
}

/** The same clauses as one drizzle condition, for `and(...)` (the pointer hits are read through drizzle). */
export function filterFragment(f: SearchFilters, alias: string): SQL | undefined {
  const built = filterSql(f, alias);
  if (!built.sql) return undefined;
  const parts = built.sql.replace(/^ AND /, '').split('?');
  const chunks: SQL[] = parts.map((part, i) => (i < built.params.length ? sql`${sql.raw(part)}${built.params[i]}` : sql.raw(part)));
  return sql.join(chunks, sql``);
}

type Prepared = { prepare: (query: string) => { all: (...args: any[]) => unknown[] } };

const CHUNK = 500;

/** Of these document ids, the ones the caller may see: the tenant's own (when there is one) and matching every filter. */
export function allowedDocIds(sqlite: Prepared, ids: string[], tenantId: string | undefined, f: SearchFilters): Set<string> {
  const allowed = new Set<string>();
  const built = filterSql(f, 'd');
  for (let i = 0; i < ids.length; i += CHUNK) {
    const slice = ids.slice(i, i + CHUNK);
    const rows = sqlite.prepare(`
      SELECT d.id FROM oracle_documents d
      WHERE d.id IN (${marks(slice.length)}) ${tenantId ? 'AND lower(d.tenant_id) = ?' : ''}${built.sql}${openRows(sqlite as Database)}
    `).all(...slice, ...(tenantId ? [tenantId.toLowerCase()] : []), ...built.params) as Array<{ id: string }>;
    for (const row of rows) allowed.add(row.id);
  }
  return allowed;
}

/** Of these ids, the ones another tenant holds (#3313): a read with no tenant header reads the default tenant only, so a
 *  vector hit that is another tenant's note is dropped. An id with no local row is kept (a remote store may hold it). */
export function otherTenantIds(sqlite: Prepared, ids: string[], tenantId: string): Set<string> {
  const other = new Set<string>();
  for (let i = 0; i < ids.length; i += CHUNK) {
    const slice = ids.slice(i, i + CHUNK);
    const rows = sqlite.prepare(`SELECT id FROM oracle_documents WHERE id IN (${marks(slice.length)}) AND lower(tenant_id) != ?`)
      .all(...slice, tenantId.toLowerCase()) as Array<{ id: string }>;
    for (const row of rows) other.add(row.id);
  }
  for (const id of closedAmong(sqlite as Database, ids)) other.add(id); // whose it is is not certain: nobody's answer
  return other;
}

/** Rows of the default space for a read with no tenant: no tenant_id, `default`, or a case an earlier build stored (`Default`, #3388). */
export function defaultSpaceSql(alias = 'd'): { sql: string; params: string[] } {
  return spaceSql(`COALESCE(${alias}.tenant_id, 'default')`, 'default');
}
