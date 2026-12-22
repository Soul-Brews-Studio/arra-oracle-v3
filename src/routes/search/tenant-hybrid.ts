/**
 * Meaning search inside a named space (X-Oracle-Tenant). handleTenantSearch is the keyword leg (SQLite/FTS, tenant clause
 * in SQL); this adds the vector leg and fuses the two with the default space's own fusion (combineSearchResults).
 *
 * Where the vectors are: ONE store per collection, keyed by document id. The indexer worker (plugin) has no tenant, and
 * core opens the model stores outside any tenant (src/vector/factory.ts), so a tenant's chunks sit beside the default
 * space's. So the store is asked for more than the page needs, and only the ids whose oracle_documents.tenant_id is this
 * tenant (and that pass type/project filters) are kept, asked wider when too few survive (localVectorOperations.search,
 * src/search/vector-filter.ts). Another tenant's hit is never returned, however close it is.
 *
 * Vector off, a collection with no index, a failing embedder or store.
 *
 * A private space never asks that store. Switched on for its own (ORACLE_PRIVATE_VECTOR_SPACES) and opened with its token, it is
 * searched there (src/vector/private-search.ts); else its answer is by keyword.
 */
import { filterResultsAsOf } from '@/search/bitemporal.ts';
import type { SearchFilters } from '@/search/filters.ts';
import { legacyFilters, singleType } from '@/search/filters.ts';
import { sqlite } from '@/db/index.ts';
import { combineSearchResults } from '@/server/handlers.ts';
import { localVectorOperations } from '@/server/vector-operations.ts';
import type { SearchResponse, SearchResult } from '@/server/types.ts';
import { localNativeVectorDisabledReason, localVectorIndexMissingReason } from '@/vector/cpu-capabilities.ts';
import { isVectorSectionEnabled } from '@/vector/config.ts';
import { getEmbeddingModels, getVectorStoreConfigByModel } from '@/vector/factory.ts';
import { selectVectorSearchModelKeys } from '@/vector/model-selection.ts';
import { currentTenantId } from '@/middleware/tenant.ts';
import { isPrivateSpace, PRIVATE_SPACE_KEYWORD_ONLY } from '@/middleware/private-spaces.ts';
import { privateVectorHits } from '@/vector/private-search.ts';
import { privateVectorsOpen } from '@/vector/private-store.ts';
import { handleTenantSearch } from './tenant-search.ts';

type TenantAnswer = SearchResponse & { mode: string; warning?: string; vectorAvailable: boolean };

/** Why no collection can answer by meaning right now, or undefined when one can (the rules handleSearch applies to the default space). */
function vectorBlockedReason(model?: string): string | undefined {
  const keys = model === 'multi' ? selectVectorSearchModelKeys('multi', getEmbeddingModels()) : [model];
  const reasons = keys.map((key) => {
    const config = getVectorStoreConfigByModel(key);
    return localNativeVectorDisabledReason(config.type) || localVectorIndexMissingReason(config);
  });
  if (reasons.some((reason) => !reason)) return undefined;
  if (!isVectorSectionEnabled()) return 'vector search is off';
  return reasons[0];
}

const keywordOnly = (answer: TenantAnswer, reason: string): TenantAnswer =>
  ({ ...answer, vectorAvailable: false, warning: [answer.warning, `vector search: ${reason}`, 'keyword results only'].filter(Boolean).join('; ') });

export async function handleTenantHybridSearch(
  query: string, type = 'all', limit = 10, offset = 0, mode: 'hybrid' | 'fts' | 'vector' = 'hybrid',
  asOfMs?: number, filters?: SearchFilters, model?: string,
): Promise<TenantAnswer | null> {
  const tenantId = currentTenantId();
  if (!tenantId) return null;
  const scope = filters ?? legacyFilters(type);
  let blocked: string | undefined;
  const ownStore = mode !== 'fts' && privateVectorsOpen(tenantId);
  if (mode !== 'fts') {
    // A private space's question must not be embedded for, or searched in, the shared store (#3436).
    if (isPrivateSpace(tenantId)) blocked = ownStore ? undefined : PRIVATE_SPACE_KEYWORD_ONLY;
    else if (!isVectorSectionEnabled()) blocked = 'vector search is off';
    else try { blocked = vectorBlockedReason(model); } catch (error) { blocked = error instanceof Error ? error.message : String(error); }
  }
  const keyword = mode === 'vector' && !blocked ? null : handleTenantSearch(query, type, limit, offset, asOfMs, scope) as TenantAnswer | null;
  if (mode === 'fts') return keyword;
  if (blocked) return keyword && keywordOnly(keyword, blocked);

  let hits: SearchResult[];
  try {
    const vector = ownStore ? { results: await privateVectorHits(sqlite, query, scope, limit) } : await localVectorOperations.search({ query, type: singleType(scope), limit, project: scope.projects.length === 1 ? scope.projects[0] : null, filters: scope, model });
    hits = vector.results;
    if (asOfMs) hits = filterResultsAsOf(sqlite, hits as unknown as Array<Record<string, unknown>>, asOfMs) as unknown as SearchResult[];
  } catch (error) {
    const reason = `error: ${error instanceof Error ? error.message : String(error)}`;
    const fallback = keyword ?? (handleTenantSearch(query, type, limit, offset, asOfMs, scope) as TenantAnswer | null);
    return fallback && keywordOnly(fallback, reason);
  }
  const combined = combineSearchResults(keyword?.results ?? [], hits);
  const { warning: _isolation, ...rest } = keyword ?? { results: [], total: 0, limit, offset, query, mode, vectorAvailable: true } as TenantAnswer;
  return { ...rest, results: combined, total: Math.max(keyword?.total ?? 0, combined.length), mode, vectorAvailable: true, ...(model ? { model } : {}) };
}
