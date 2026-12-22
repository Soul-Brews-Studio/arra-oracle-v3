import { vectorScoresForBlend } from './vector-blend.ts';
import { detectProject } from '@/server/project-detect.ts';
import { onePerSourceFile } from '@/search/one-per-file.ts';
import { augmentQueryWithAcronyms } from '@/search/acronyms.ts';
import { currentTenantId } from '@/middleware/tenant.ts';
import { rerankByEntityLinks } from '@/search/entity-ranking.ts';
import { queryPointerIndex } from '@/search/pointer-index.ts';
import { noteRankingSignalCoverage } from '@/search/signal-health.ts';
import { rerankCandidates } from '@/server/reranker.ts';
import type { SearchResult } from '@/server/types.ts';
import { filterResultsAsOf, parseAsOf } from '@/search/bitemporal.ts';
import { compactSearchResults, parseSearchRetrievalMode } from '@/search/compact-summary.ts';
import { candidatePoolSize } from '@/search/retrieve-depth.ts';
import { asOfResponse } from '@/routes/search/asof.ts';
import { isVectorSectionEnabled } from '@/vector/config.ts';
import type { ToolContext, ToolResponse, OracleSearchInput } from '../types.ts';
import { applyEntityLinkBoost, hasEntityLinkSearchHook, queryEntityLinks } from './entities.ts';
import { searchFts, mapFtsResults, enrichSupersedeFlags } from './fts.ts';
import { attachRowFields } from '@/search/row-fields.ts';
import { hasWhoSaid } from '@/search/who-said.ts';
import { attachSearchEvidence, combineResults, sanitizeFtsQuery } from './helpers.ts';
import { commonTerms } from '@/search/common-terms.ts';
import { vectorSearch } from './vector.ts';
import { privateVectorHits } from '@/vector/private-search.ts';
import { privateVectorsOpen } from '@/vector/private-store.ts';
import type { ModelOutcome } from '@/vector/multi-search.ts';
import { checkSearchModel } from './model.ts';
import { sqliteSettingReader } from '@/tiers/for-docs.ts';
import { applyTierSearch, parseSearchSort, planTierSearch } from '@/tiers/search.ts';
import { loadTiers } from '@/tiers/store.ts';
import { oneList } from '@/search/one-list.ts';
import { thaiWordHits, thaiWordsMatch } from '@/search/thai-words.ts';
import { searchTraceAnswer } from './trace.ts';
import { isPrivateSpace, PRIVATE_SPACE_KEYWORD_ONLY } from '@/middleware/private-spaces.ts';
import { describeFilters, hasFilters, parseSearchFilters, projectLabel, typeLabel, withCwdProject } from '@/search/filters.ts';
import { errorForLog } from '@/util/log-text.ts';

let logSearchFn: typeof import('@/server/logging.ts').logSearch | null = null;
async function loadLogSearch(): Promise<typeof import('@/server/logging.ts').logSearch> {
  logSearchFn ??= (await import('@/server/logging.ts')).logSearch;
  return logSearchFn;
}

export async function handleSearch(ctx: ToolContext, input: OracleSearchInput): Promise<ToolResponse> {
  const startTime = Date.now();
  const { query, limit = 5, offset = 0, mode = 'hybrid', cwd } = input;
  if (!query || query.trim().length === 0) throw new Error('Query cannot be empty');
  const model = checkSearchModel(input.model);
  const retrieval = parseSearchRetrievalMode(input.retrieval);
  if (!retrieval.ok) throw new Error(retrieval.error);
  const asOf = parseAsOf(input.asOf);
  if (!asOf.ok) throw new Error(asOf.error);

  const tierSort = parseSearchSort(input.sort);
  if (!tierSort) throw new Error('Invalid sort. Expected one of: relevance, tier, newest');
  const augmentedQuery = augmentQueryWithAcronyms(query);
  const safeQuery = sanitizeFtsQuery(augmentedQuery, commonTerms(ctx.sqlite));   // src/search/common-terms.ts
  const retrieveDepth = candidatePoolSize(limit);
  // type, project, org, tag and who said it: one parser for MCP and HTTP (src/search/filters.ts); a bad type or org is refused.
  const parsedFilters = parseSearchFilters({ type: input.type, project: input.project, org: input.org, tag: input.tag, match: input.match,
    said_by: input.said_by, room: input.room, said_after: input.said_after, said_before: input.said_before });
  if (!parsedFilters.ok) throw new Error(parsedFilters.error);
  const filters = withCwdProject(parsedFilters.filters, detectProject(cwd));
  const type = typeLabel(filters);
  const resolvedProject = projectLabel(filters);
  let warning: string | undefined;
  let vectorSearchError = false;
  const requestedMode = mode;
  let effectiveMode = mode;
  const vectorSectionEnabled = requestedMode !== 'fts' && isVectorSectionEnabled();
  let vectorAvailable = requestedMode !== 'fts' ? vectorSectionEnabled : undefined;
  if (requestedMode !== 'fts' && !vectorSectionEnabled) effectiveMode = 'fts';
  const searchTenant = currentTenantId();
  // A named space is searched by meaning too: the vectors are one store keyed by doc id and vectorSearch keeps only this tenant's ids.
  const namedSpace = !!searchTenant && searchTenant !== 'default';
  if (requestedMode !== 'fts' && ctx.vectorStatus === 'degraded') {
    effectiveMode = 'fts';
    vectorAvailable = false;
    warning = `Vector search degraded: ${ctx.vectorReason ?? 'embedder unavailable'}. Using FTS5 only.`;
  }
  const ownStore = requestedMode !== 'fts' && privateVectorsOpen(searchTenant); // a private space switched on, opened with its token (#3436)
  if (ownStore) { effectiveMode = requestedMode; vectorAvailable = true; warning = undefined; } // the shared embedder's state says nothing about it
  else if (requestedMode !== 'fts' && isPrivateSpace(searchTenant)) {
    effectiveMode = 'fts';
    vectorAvailable = false;
    warning = `Vector search: ${PRIVATE_SPACE_KEYWORD_ONLY}. Using FTS5 only.`;
  }

  const tierPlan = planTierSearch(loadTiers(sqliteSettingReader(ctx.sqlite)), input.tier, tierSort, !asOf.value && !hasWhoSaid(filters)); // no fold: a successor may be someone else's words
  const ftsTiers = tierPlan.explicit && !tierPlan.supersededAsked ? [...(tierPlan.allowed ?? [])] : null;
  let ftsRawResults: ReturnType<typeof searchFts> = [];
  if (effectiveMode !== 'vector' && safeQuery) {
    try {
      ftsRawResults = searchFts(ctx, safeQuery, filters, retrieveDepth, resolvedProject, ftsTiers);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      warning = `FTS5 keyword search unavailable: ${errorMessage}`;
      console.error('[FTS5]', errorForLog(error));
    }
  }

  // Announce a dark signal once rather than letting it stay invisible (#2880).
  noteRankingSignalCoverage(ctx.sqlite, 'pointer-index', 'oracle_pointer_index');
  const pointerResults = queryPointerIndex(ctx.sqlite, {
    query: augmentedQuery,
    filters,
    limit: retrieveDepth,
    tenantId: currentTenantId(),
  });

  let vecResults: Awaited<ReturnType<typeof vectorSearch>> = [];
  const multiModels: ModelOutcome[] = []; // model=multi: what each collection did
  if (effectiveMode !== 'fts') {
    try {
      vecResults = ownStore ? await privateVectorHits(ctx.sqlite, augmentedQuery, filters, retrieveDepth) : await vectorSearch(ctx, augmentedQuery, filters, retrieveDepth, model, null, multiModels);
    } catch (error) {
      vectorSearchError = true;
      vectorAvailable = false;
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.error('[Vector]', errorForLog(error));
      warning = `Vector search unavailable: ${errorMessage}. Using FTS5 only.`;
    }
    if (vecResults.length === 0 && !vectorSearchError) {
      warning ||= 'Vector search returned no results. Using FTS5 results.';
    }
  }

  const ftsResults = mapFtsResults(ftsRawResults);
  const normalizedVectorResults = vectorScoresForBlend(vecResults);
  const combinedResults = combineResults(ftsResults, normalizedVectorResults, 0.5, 0.5, pointerResults);
  const entityRankedResults = rerankByEntityLinks(ctx.sqlite, combinedResults, augmentedQuery, currentTenantId());
  const reranked = await rerankCandidates({
    query,
    candidates: entityRankedResults.slice(0, retrieveDepth),
    getText: (result) => result.content,
  });
  const finalResults = reranked.reranked
    ? [...reranked.results, ...entityRankedResults.slice(retrieveDepth)]
    : entityRankedResults;
  const hasEntityHook = hasEntityLinkSearchHook(ctx);
  const entityLinksEnabled = requestedMode !== 'fts' && ((effectiveMode !== 'fts' && !namedSpace) || hasEntityHook); // entity sidecars are per tenant path: not asked for a space that has none
  let entityLinkHits: Awaited<ReturnType<typeof queryEntityLinks>> = [];
  let entityLinkWarning: string | undefined;
  if (entityLinksEnabled && finalResults.length > 0) {
    try {
      entityLinkHits = await queryEntityLinks(ctx, augmentedQuery, retrieveDepth, model);
    } catch (error) {
      entityLinkWarning = error instanceof Error ? error.message : String(error);
      console.error('[EntityLinkSearch]', errorForLog(error));
    }
  }
  const entityBoost = applyEntityLinkBoost(finalResults, entityLinkHits);
  const asOfResults = onePerSourceFile(filterResultsAsOf(
    ctx.sqlite,
    entityBoost.results as unknown as Array<Record<string, unknown>>,
    asOf.value,
  ) as unknown as typeof entityBoost.results); // best chunk per file (#3103)
  // Memory tiers: tiers that are off, `hidden` or `ask` stay out unless named; boosted tiers x1.25 (src/tiers/search.ts).
  const temporalResults = applyTierSearch(ctx.sqlite, asOfResults, tierPlan);
  // A question with Thai in it: the notes that only the words of its Thai runs find follow the finished list (src/search/thai-words.ts).
  const wordHits = effectiveMode === 'vector' ? [] : thaiWordHits(ctx.sqlite, thaiWordsMatch(augmentedQuery, commonTerms(ctx.sqlite), safeQuery), { filters, plan: tierPlan, asOfMs: asOf.value, onePerFile: true })
    .map(({ project: _project, origin: _origin, ...hit }) => ({ ...hit, content: hit.content.substring(0, 500), ftsScore: hit.score, score: hit.score * 0.5 }));
  const listed = oneList<{ id: string; score?: number }>({ whole: temporalResults, words: wordHits, onePerFile: true }) as typeof temporalResults; // one list, pages are slices of it
  const totalMatches = listed.length;
  let results: Array<Record<string, unknown>> = attachSearchEvidence(listed.slice(offset, offset + limit));
  enrichSupersedeFlags(ctx, results);
  attachRowFields(ctx.sqlite, results);
  const compact = retrieval.mode === 'compact-summary' ? compactSearchResults(results, query) : null;
  if (compact) results = compact.results;

  const ftsCount = results.filter((result) => result.source === 'fts').length;
  const vectorCount = results.filter((result) => result.source === 'vector').length;
  const hybridCount = results.filter((result) => result.source === 'hybrid').length;
  const searchTime = Date.now() - startTime;
  const metadata = {
    mode,
    project: resolvedProject,
    ...(hasFilters(filters) ? { filters: describeFilters(filters) } : {}),
    limit,
    retrieveDepth,
    offset,
    total: totalMatches,
    ftsMatches: ftsRawResults.length,
    vectorMatches: vecResults.length,
    ...(model === 'multi' ? { model, models: multiModels } : {}),
    sources: { fts: ftsCount, vector: vectorCount, hybrid: hybridCount },
    searchTime,
    pointerIndex: {
      enabled: true,
      strategy: 'topic_entity_date_pointer_fast_path',
      hits: pointerResults.length,
    },
    ...(requestedMode !== 'fts' ? { vectorAvailable: vectorAvailable === true } : {}),
    reranked: reranked.reranked,
    ...(reranked.fallbackReason ? { rerankFallbackReason: reranked.fallbackReason } : {}),
    ...(entityLinksEnabled ? {
      entityLinks: {
        enabled: true,
        strategy: 'entity-link-sidecar-rank-boost',
        graph: false,
        hits: entityLinkHits.length,
        boosted: entityBoost.boosted,
        ...(entityLinkWarning ? { warning: entityLinkWarning } : {}),
      },
    } : {}),
    ...(compact ? { retrieval: compact.metadata } : {}),
    ...(warning ? { warning } : {}),
    ...asOfResponse(asOf.value),
  };

  console.error(`[MCP:SEARCH] query=${query.length} chars → ${results.length} results in ${searchTime}ms`);
  try {
    const logSearch = await loadLogSearch();
    // `resolvedProject`, not `project`: the caller may omit it and let cwd detection
    // supply it, and telemetry that only recorded the explicit form would report those
    // searches as unscoped. Omitting it entirely left `search_log.project` NULL for every
    // row, so scoped and unscoped searches were indistinguishable after the fact (#2955).
    logSearch(query, type, mode, results.length, searchTime, results as unknown as SearchResult[], resolvedProject ?? undefined);
  } catch (error) {
    console.error('[MCP:SEARCH] Failed to log search to database:', errorForLog(error));
  }

  const trace = searchTraceAnswer(input, query, results, { project: resolvedProject ?? undefined, durationMs: searchTime });

  return {
    content: [{
      type: 'text',
      text: JSON.stringify({ results, total: results.length, query, ...trace, ...asOfResponse(asOf.value), metadata }, null, 2),
    }],
  };
}
