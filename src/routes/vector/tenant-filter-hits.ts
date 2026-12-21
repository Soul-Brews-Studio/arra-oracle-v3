/**
 * Tenant filter for the vector routes that return hits or rows straight from a store (#3383): fanout and export.
 * A named tenant keeps only its own documents; no header = the default tenant (rowless hits stay visible, #3313);
 * an all-spaces read keeps everything except private spaces (#3374).
 */
import { sqlite } from '@/db/index.ts';
import { currentTenantId, DEFAULT_TENANT_ID, readTenantId } from '@/middleware/tenant.ts';
import { privateSpaces } from '@/middleware/private-spaces.ts';
import { defaultTenantHits } from '@/search/default-tenant-hits.ts';
import { NO_FILTERS } from '@/search/filters.ts';
import { allowedDocIds } from '@/search/filters-sql.ts';

/** The tenant a result cache entry belongs to. */
export function cacheTenant(): string {
  return readTenantId() ?? '*';
}

function privateIds(ids: string[]): Set<string> {
  const priv = [...privateSpaces()];
  const out = new Set<string>();
  if (priv.length === 0 || ids.length === 0) return out;
  for (let i = 0; i < ids.length; i += 500) {
    const slice = ids.slice(i, i + 500);
    const rows = sqlite.prepare(
      `SELECT id FROM oracle_documents WHERE id IN (${slice.map(() => '?').join(',')}) AND tenant_id IN (${priv.map(() => '?').join(',')})`,
    ).all(...slice, ...priv) as Array<{ id: string }>;
    for (const row of rows) out.add(row.id);
  }
  return out;
}

export function tenantFilterHits<T>(
  hits: T[],
  docIdOf: (hit: T) => string,
  metadataOf: (hit: T) => Record<string, unknown> | null | undefined = () => undefined,
): T[] {
  if (hits.length === 0) return hits;
  const tenantId = readTenantId();
  if (!tenantId) {
    const hidden = privateIds(hits.map(docIdOf));
    return hidden.size ? hits.filter((hit) => !hidden.has(docIdOf(hit))) : hits;
  }
  if (tenantId === DEFAULT_TENANT_ID && !currentTenantId()) return defaultTenantHits(sqlite, hits, docIdOf, metadataOf);
  const allowed = allowedDocIds(sqlite, hits.map(docIdOf), tenantId, NO_FILTERS);
  return hits.filter((hit) => allowed.has(docIdOf(hit)));
}
