/**
 * Vector hits for a read with no tenant (#3313). No tenant header = the default tenant, but a vector store's metadata
 * may carry no tenant_id (rows written before tenants), so a metadata filter on tenant_id = 'default' would drop the
 * default tenant's own legacy rows. Instead a hit is dropped when its metadata names another tenant, or when its local
 * document row belongs to another tenant; a hit with neither is kept (a remote store may hold it).
 */
import { DEFAULT_TENANT_ID, allSpacesActive, currentTenantId } from '../middleware/tenant.ts';
import { otherTenantIds } from './filters-sql.ts';

type Prepared = Parameters<typeof otherTenantIds>[0];

/** True when a read must be narrowed to the default tenant here: no tenant, and not an all-spaces read (#3312). */
export function readsDefaultByOmission(): boolean {
  return !currentTenantId() && !allSpacesActive();
}

export function tenantOfMetadata(metadata: Record<string, unknown> | null | undefined): string | undefined {
  const value = metadata?.tenant_id ?? metadata?.tenantId ?? metadata?.tenant;
  return typeof value === 'string' && value ? value.trim().toLowerCase() : undefined; // one spelling per space (#3388): a stamp an earlier build wrote as `Blue` is `blue`
}

/** Of these hits, the ones the default tenant may see. `docIdOf` names the local document a hit stands for. */
export function defaultTenantHits<T>(
  sqlite: Prepared,
  hits: T[],
  docIdOf: (hit: T) => string,
  metadataOf: (hit: T) => Record<string, unknown> | null | undefined,
): T[] {
  if (hits.length === 0) return hits;
  const other = otherTenantIds(sqlite, hits.map(docIdOf).filter(Boolean), DEFAULT_TENANT_ID);
  return hits.filter((hit) => {
    const tenant = tenantOfMetadata(metadataOf(hit));
    return (tenant === undefined || tenant === DEFAULT_TENANT_ID) && !other.has(docIdOf(hit));
  });
}
