/**
 * The VECTOR_URL proxy answers for the whole remote store; it never saw the caller's space (#3388). Each answer is narrowed
 * here with the rule the local handlers use (tenant-filter-hits.ts, #3383) before it is sent on.
 */
import { tenantDocExists } from '@/server/vector-handlers/similar.ts';
import { readTenantId } from '@/middleware/tenant.ts';
import { spaceVectorCount } from '@/vector/space-count.ts';
import type { MapResponse, SimilarResponse, VectorStatsResponse } from '@/server/vector-proxy.ts';
import { tenantFilterHits } from './tenant-filter-hits.ts';

/** The question side of /api/similar: a doc the caller's space does not own has no neighbours to show. */
export function similarAllowed(docId: string): boolean {
  const tenantId = readTenantId();
  return !tenantId || tenantDocExists(docId, tenantId);
}

export function tenantFilterSimilar(remote: SimilarResponse): SimilarResponse {
  return { ...remote, results: tenantFilterHits(remote.results ?? [], (hit) => hit.id) };
}

export function tenantFilterMap(remote: MapResponse): MapResponse {
  const documents = tenantFilterHits(remote.documents ?? [], (doc) => doc.id)
    .map((doc) => ({ ...doc, chunk_ids: tenantFilterHits(doc.chunk_ids ?? [], (id) => id) }));
  return { ...remote, documents, total: documents.length };
}

/** Counts only: a named space is told its own number, the default space and an admin read the whole one. */
export function scopeRemoteStats(remote: VectorStatsResponse): VectorStatsResponse {
  return {
    ...remote,
    vector: { ...remote.vector, count: spaceVectorCount(remote.vector.count) },
    ...(remote.vectors ? { vectors: remote.vectors.map((v) => ({ ...v, count: spaceVectorCount(v.count) })) } : {}),
  };
}
