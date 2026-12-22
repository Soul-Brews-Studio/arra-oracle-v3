import { eq, gt, lt, or, sql } from 'drizzle-orm';
import { indexingVisible } from '@/indexer/status.ts';
import { db, indexingStatus, oracleDocuments } from '@/db/index.ts';
import { currentTenantId } from '@/middleware/tenant.ts';

/**
 * True when this DB also hosts other oracles' rows (tenants joined this arra). Two range seeks on idx_documents_tenant:
 * `tenant_id != 'default'` can use no index, so on a one-tenant DB it read all 524k index entries to answer no.
 */
export function hostsOtherTenants(): boolean {
  return Boolean(db.select({ one: sql<number>`1` }).from(oracleDocuments)
    .where(or(lt(oracleDocuments.tenantId, 'default'), gt(oracleDocuments.tenantId, 'default'))).limit(1).get());
}

/**
 * The tenant a stats read counts: the caller's, else `default` once other tenants share the DB. Without the default
 * case the no-tenant read summed every hosted oracle (327,888 vs 2,630, #3110).
 */
export function statsTenant(): string | null {
  return currentTenantId() ?? (hostsOtherTenants() ? 'default' : null);
}

/**
 * Whether an index run is going on: one row by primary key, cheap enough for the server thread. The document
 * counts that used to sit beside it here now run on the count worker (src/db/cached-inventory.ts).
 */
export function isIndexingNow(): boolean {
  try {
    const row = db.select({ isIndexing: indexingStatus.isIndexing, tenantId: indexingStatus.tenantId }).from(indexingStatus)
      .where(eq(indexingStatus.id, 1)).get();
    return Boolean(row?.isIndexing) && indexingVisible(row?.tenantId); // another space's run is not this space's (#3388)
  } catch {
    return false; // a database from before indexing_status existed
  }
}
