import { ensureVectorStoreConnected, getEmbeddingModels } from '@/vector/factory.ts';
import { primaryModelKey } from '@/vector/primary-model.ts';
import { activeTenantId, currentTenantId } from '@/middleware/tenant.ts';
import { cosineDistanceToSimilarity } from '@/vector/scoring.ts';
import { selectVectorSearchModelKeys } from '@/vector/model-selection.ts';
import { searchEveryModel, type ModelOutcome } from '@/vector/multi-search.ts';
import type { ToolContext } from '../types.ts';
import { parseConceptsFromMetadata } from './helpers.ts';
import { legacyFilters, needsPostFilter, singleType, type SearchFilters } from '@/search/filters.ts';
import { allowedDocIds, otherTenantIds } from '@/search/filters-sql.ts';
import { fetchPastFilters } from '@/search/vector-filter.ts';
import type { VectorResult } from './types.ts';
import { isPrivateSpace } from '@/middleware/private-spaces.ts';

/**
 * `model: "multi"`: every enabled collection (primary first), a down or empty one skipped, the rest fused by
 * reciprocal rank like `GET /api/search?model=multi` (#3176). `outcomes` receives what each collection did.
 */
async function multiVectorSearch(
  ctx: ToolContext, query: string, filters: SearchFilters, limit: number, outcomes: ModelOutcome[],
): Promise<VectorResult[]> {
  const keys = selectVectorSearchModelKeys('multi', getEmbeddingModels()).filter((key): key is string => key !== undefined);
  const { results, models, failures } = await searchEveryModel(keys, {
    searchOne: (key) => singleVectorSearch(ctx, query, filters, limit, key, true),
    rows: async (key) => (await (await ensureVectorStoreConnected(key)).getStats()).count,
  });
  outcomes.push(...models);
  if (results.length === 0 && failures.length > 0 && failures.length === keys.length) console.error('[Vector ERROR] every collection failed:', failures[0]);
  return results.slice(0, limit);
}

/**
 * Vector search using the configured vector store, post-filtered by tenant and by every search filter.
 * `scope` is a content type key / 'all' with `project` beside it (the old arguments), or the parsed filters.
 * `model: "multi"` fuses every collection.
 */
export async function vectorSearch(
  ctx: ToolContext,
  query: string,
  scope: string | SearchFilters,
  limit: number,
  model?: string,
  project: string | null = null,
  outcomes: ModelOutcome[] = [],
): Promise<VectorResult[]> {
  // A private space's question is never embedded for, or searched in, the shared store (#3436); no collection is opened either.
  if (isPrivateSpace(currentTenantId())) return [];
  const filters = typeof scope === 'string' ? legacyFilters(scope, project) : scope;
  if (model === 'multi') return multiVectorSearch(ctx, query, filters, limit, outcomes);
  return singleVectorSearch(ctx, query, filters, limit, model);
}

async function singleVectorSearch(
  ctx: ToolContext,
  query: string,
  filters: SearchFilters,
  limit: number,
  model?: string,
  rethrow = false,
): Promise<VectorResult[]> {
  if (isPrivateSpace(currentTenantId())) return []; // the backstop for callers that skip vectorSearch()
  try {
    const type = singleType(filters);
    // A named space checks every hit against oracle_documents (type included): vectors written through host.documents.put
    // carry no type in their metadata, so a store-side type filter would drop them all.
    const whereFilter = type !== 'all' && !currentTenantId() ? { type } : undefined;
    const store = model ? await ensureVectorStoreConnected(model) : ctx.vectorStore;
    console.error(`[VectorSearch] Query: "${query.substring(0, 50)}..." limit=${limit} model=${model || 'default'}`);

    // Over-fetch (and widen, when too few survive) when filtered: hits outside the project, org, types or tags are
    // dropped below, not by the store.
    const tenantId = currentTenantId();
    const check = tenantId || needsPostFilter(filters);
    const { results, allowed: allowedIds } = await fetchPastFilters(
      limit,
      (k) => store.query(query, k, whereFilter),
      check ? (ids) => allowedDocIds(ctx.sqlite, ids, tenantId, filters) : null,
      !!check, // a tenant drops hits too: ask wider when too few of the nearest are its own
    );
    console.error(`[VectorSearch] Results: ${results.ids?.length || 0} documents`);
    if (!results.ids || results.ids.length === 0) return [];
    // No tenant (stdio, or no header) = the default tenant (#3313): another tenant's note never answers.
    const foreign = tenantId ? null : otherTenantIds(ctx.sqlite, results.ids, activeTenantId());

    const resolvedModelName = model || primaryModelKey();
    const rowOf = docRows(ctx.sqlite, results.ids);
    const mappedResults: VectorResult[] = [];

    for (let i = 0; i < results.ids.length; i++) {
      const id = results.ids[i];
      if ((allowedIds && !allowedIds.has(id)) || foreign?.has(id)) continue;
      if (mappedResults.length >= limit) break;
      const metadata = results.metadatas[i] as Record<string, unknown> | null;
      const rawDistance = results.distances[i] || 0;
      const score = cosineDistanceToSimilarity(rawDistance);
      mappedResults.push({
        id,
        type: (metadata?.type as string) || rowOf.get(id)?.type || 'unknown',
        content: (results.documents[i] || '').substring(0, 500),
        source_file: (metadata?.source_file as string) || rowOf.get(id)?.source_file || '',
        concepts: parseConceptsFromMetadata(metadata?.concepts),
        score,
        distance: rawDistance,
        model: resolvedModelName,
        source: 'vector',
      });
    }

    return mappedResults;
  } catch (error) {
    const errorMsg = error instanceof Error ? error.stack || error.message : String(error);
    console.error('[Vector ERROR]', errorMsg);
    if (rethrow) throw error; // multi: the caller skips this collection and says why
    return [];
  }
}

/** type and source_file from oracle_documents, for vectors whose metadata lacks them (written through host.documents.put). */
function docRows(sqlite: ToolContext['sqlite'], ids: string[]): Map<string, { type: string; source_file: string }> {
  const out = new Map<string, { type: string; source_file: string }>();
  for (let i = 0; i < ids.length; i += 500) {
    const slice = ids.slice(i, i + 500);
    const rows = sqlite.prepare(`SELECT id, type, source_file FROM oracle_documents WHERE id IN (${slice.map(() => '?').join(',')})`)
      .all(...slice) as Array<{ id: string; type: string; source_file: string }>;
    for (const r of rows) out.set(r.id, r);
  }
  return out;
}
