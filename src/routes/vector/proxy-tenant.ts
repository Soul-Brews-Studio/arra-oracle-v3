/**
 * The VECTOR_URL proxy answers for the whole remote store; it never saw the caller's space (#3388). Each answer is narrowed
 * here with the rule the local handlers use (tenant-filter-hits.ts, #3383) before it is sent on.
 */
import { tenantDocExists } from '@/server/vector-handlers/similar.ts';
import { readTenantId } from '@/middleware/tenant.ts';
import { spaceVectorCount } from '@/vector/space-count.ts';
import type { CompareResponse, MapResponse, SimilarResponse, VectorStatsResponse } from '@/server/vector-proxy.ts';
import { tenantFilterHits } from './tenant-filter-hits.ts';
import { computeAgreement, type ByModel } from './agreement.ts';

/** The question side of /api/similar: a doc the caller's space does not own has no neighbours to show. */
export function similarAllowed(docId: string): boolean {
  const tenantId = readTenantId();
  return !tenantId || tenantDocExists(docId, tenantId);
}

export function tenantFilterSimilar(remote: SimilarResponse): SimilarResponse {
  return { ...remote, results: tenantFilterHits(remote.results ?? [], (hit) => hit.id) };
}

export function tenantFilterMap(remote: MapResponse): MapResponse {
  const documents = tenantFilterHits(remote.documents ?? [], (doc) => doc.id);
  // one filter call for every chunk id, not one per document (up to 10k queries per request)
  const keep = new Set(tenantFilterHits([...new Set(documents.flatMap((doc) => doc.chunk_ids ?? []))], (id) => id));
  documents.forEach((doc, i) => { documents[i] = { ...doc, chunk_ids: (doc.chunk_ids ?? []).filter((id) => keep.has(id)) }; });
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

/** /api/compare through VECTOR_URL: each model's hits (text included) keep to the caller's space, agreement is recomputed. */
export function tenantFilterCompare(remote: CompareResponse): CompareResponse {
  const byModel: Record<string, unknown> = {};
  const lists: ByModel = {};
  for (const [model, entry] of Object.entries(remote.byModel ?? {})) {
    const results = (entry as { results?: Array<{ id: string }> } | null)?.results;
    if (!Array.isArray(results)) { byModel[model] = entry; continue; }
    const kept = tenantFilterHits(results, (hit) => hit.id);
    byModel[model] = { ...(entry as object), results: kept };
    lists[model] = kept;
  }
  return { ...remote, byModel, agreement: computeAgreement(lists) };
}
