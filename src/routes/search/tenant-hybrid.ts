/**
 * Meaning search inside a named space (X-Oracle-Tenant). handleTenantSearch is the keyword leg (SQLite/FTS, tenant clause
 * in SQL); this adds the vector leg and blends the two with the one blend of every door (src/search/blend.ts).
 *
 * Where the vectors are: ONE store per collection, keyed by document id. The indexer worker (plugin) has no tenant, and
 * core opens the model stores outside any tenant (src/vector/factory.ts), so a tenant's chunks sit beside the default
 * space's. So the store is asked for more than the page needs, and only the ids whose oracle_documents.tenant_id is this
 * tenant (and that pass type/project filters) are kept, asked wider when too few survive (localVectorOperations.search,
 * src/search/vector-filter.ts). Another tenant's hit is never returned, however close it is.
 *
 * Vector off, a collection with no index, a failing embedder or store.
 */
import { filterResultsAsOf } from '@/search/bitemporal.ts';
import type { SearchFilters } from '@/search/filters.ts';
import { legacyFilters, singleType } from '@/search/filters.ts';
import { sqlite } from '@/db/index.ts';
import { blendRows, noteShare } from '@/search/blend.ts';
import { logDocumentAccess, unlogged } from '@/server/logging.ts';
import { localVectorOperations } from '@/server/vector-operations.ts';
import { candidatePoolSize } from '@/search/retrieve-depth.ts';
import type { SearchResponse, SearchResult } from '@/server/types.ts';
import { localNativeVectorDisabledReason, localVectorIndexMissingReason } from '@/vector/cpu-capabilities.ts';
import { isVectorSectionEnabled } from '@/vector/config.ts';
import { getEmbeddingModels, getVectorStoreConfigByModel } from '@/vector/factory.ts';
import { selectVectorSearchModelKeys } from '@/vector/model-selection.ts';
import { currentTenantId } from '@/middleware/tenant.ts';
import type { Counted } from '@/search/keyword-count.ts';
import { isPrivateSpace, PRIVATE_SPACE_KEYWORD_ONLY } from '@/middleware/private-spaces.ts';
import { handleTenantSearch } from './tenant-search.ts';

type TenantAnswer = SearchResponse & Counted & { mode: string; warning?: string; vectorAvailable: boolean };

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

/** A keyword answer on the blend's scale: one list, so its own order, as in the default space and the tool. A later page goes on where it starts. */
const alone = <T extends TenantAnswer | null>(answer: T): T =>
  answer && { ...answer, results: blendRows(answer.results.map((row, i) => ({ ...row, place: answer.offset + i })), [], () => 1) };

const keywordOnly = (answer: TenantAnswer, reason: string): TenantAnswer =>
  ({ ...alone(answer), vectorAvailable: false, warning: [answer.warning, `vector search: ${reason}`, 'keyword results only'].filter(Boolean).join('; ') });

export async function handleTenantHybridSearch(
  query: string, type = 'all', limit = 10, offset = 0, mode: 'hybrid' | 'fts' | 'vector' = 'hybrid',
  asOfMs?: number, filters?: SearchFilters, model?: string,
): Promise<TenantAnswer | null> {
  const tenantId = currentTenantId();
  if (!tenantId) return null;
  const scope = filters ?? legacyFilters(type);
  let blocked: string | undefined;
  if (mode !== 'fts') {
    // A private space has no vectors of its own yet (#3436), and its question must not be embedded for, or searched in, the shared store.
    if (isPrivateSpace(tenantId)) blocked = PRIVATE_SPACE_KEYWORD_ONLY;
    else if (!isVectorSectionEnabled()) blocked = 'vector search is off';
    else try { blocked = vectorBlockedReason(model); } catch (error) { blocked = error instanceof Error ? error.message : String(error); }
  }
  const page = () => handleTenantSearch(query, type, limit, offset, asOfMs, scope) as TenantAnswer | null;
  if (mode === 'fts') return alone(page());
  if (blocked) { const keyword = page(); return keyword && keywordOnly(keyword, blocked); }

  // Both lists are as long as the ones the default space and oracle_search blend (retrieve-depth.ts), whatever the page:
  // a note's part of the sum depends on its place in a list, so a shorter list is another order. The page is cut after.
  const pool = candidatePoolSize(offset + limit);
  const keyword = mode === 'vector' ? null : unlogged(() => handleTenantSearch(query, type, pool, 0, asOfMs, scope)) as TenantAnswer | null;
  let hits: SearchResult[];
  try {
    const vector = await localVectorOperations.search({ query, type: singleType(scope), limit: pool, project: scope.projects.length === 1 ? scope.projects[0] : null, filters: scope, model });
    hits = vector.results;
    if (asOfMs) hits = filterResultsAsOf(sqlite, hits as unknown as Array<Record<string, unknown>>, asOfMs) as unknown as SearchResult[];
  } catch (error) {
    const fallback = page();
    return fallback && keywordOnly(fallback, `error: ${error instanceof Error ? error.message : String(error)}`);
  }
  const blended = blendRows(keyword?.results ?? [], hits, noteShare(sqlite, query, keyword?.results ?? []));
  const combined = blended.slice(offset, offset + limit);
  combined.forEach((row) => logDocumentAccess(row.id, 'search', (row as { project?: string }).project)); // the rows that are shown, as a keyword page logs its own
  const { warning: _isolation, ...rest } = keyword ?? { results: [], total: 0, limit, offset, query, mode, vectorAvailable: true } as TenantAnswer;
  return { ...rest, results: combined, total: Math.max(keyword?.total ?? 0, blended.length), limit, offset, mode, vectorAvailable: true, ...(model ? { model } : {}) };
}
