/**
 * GET /api/search — hybrid/FTS/vector search with input sanitization.
 */

import { getSetting, sqlite } from '@/db/index.ts';
import { allSpacesActive, currentTenantId } from '@/middleware/tenant.ts';
import { allSpacesDenied } from '@/middleware/all-spaces.ts';
import { augmentQueryWithAcronyms } from '@/search/acronyms.ts';
import { filterResultsAsOf, parseAsOf } from '@/search/bitemporal.ts';
import { compactSearchResults, parseSearchRetrievalMode } from '@/search/compact-summary.ts';
import { rerankByEntityLinks } from '@/search/entity-ranking.ts';
import { commonTerms } from '@/search/common-terms.ts';
import { appendWordHits, thaiWordHits, thaiWordsMatch } from '@/search/thai-words.ts';
import { VECTOR_URL } from '@/config.ts';
import { spaceClause } from './space-list.ts';
import { attachSupersedeStatus, supersedeWarnings } from '@/search/supersede-status.ts';
import { handleSearch } from '@/server/handlers.ts';
import { detectProject } from '@/server/project-detect.ts';
import { logSearch, unlogged } from '@/server/logging.ts';
import { asOfResponse } from './asof.ts';
import { SearchQuery } from './model.ts';
import { parseOptionalSearchModel } from './model-key.ts';
import { parseOffset, parsePositiveInt, parseSearchMode } from './query.ts';
import { handleTenantHybridSearch } from './tenant-hybrid.ts';
import { handleAllSpacesSearch } from './all-spaces.ts';
import { filterBySpace, parseSpace, type Space } from '@/arra/space.ts';
import { applyTierSearch, parseSearchSort, planTierSearch } from '@/tiers/search.ts';
import { loadTiers } from '@/tiers/store.ts';
import { parseSearchFilters, projectLabel, typeLabel, describeFilters, hasFilters, withCwdProject } from '@/search/filters.ts';
import { route } from '../route.ts';

const ALL_SPACES_MAX_OFFSET = 10_000;
const WIDEST_POOL = 200;
type Pool = Array<{ id?: string; score?: number }>;

export default route('GET /api/search', (app, path) => app.get(path,
  async ({ query, set, request }) => {
    // All spaces: the caller is authenticated by now (api-key-auth, api-token); may they read every tenant? (#3299)
    const denied = allSpacesActive() ? allSpacesDenied(request.headers) : null;
    if (denied) { set.status = 403; return { success: false, error: denied }; }
    const q = query.q;
    if (!q) {
      set.status = 400;
      return { error: 'Missing query parameter: q' };
    }

    const sanitizedQ = q
      .replace(/<[^>]*>/g, '')
      .replace(/[\x00-\x1f]/g, '')
      .trim();
    if (!sanitizedQ) {
      set.status = 400;
      return { error: 'Invalid query: empty after sanitization' };
    }

    // type, project(s), org and tag: the same parser as the MCP tool (src/search/filters.ts); a bad type or org is a 400.
    const parsedFilters = parseSearchFilters({ type: query.type, project: query.project, org: query.org, tag: query.tag, match: query.match });
    if (!parsedFilters.ok) {
      set.status = 400;
      return { error: parsedFilters.error };
    }
    const filters = parsedFilters.filters;
    const type = typeLabel(filters);
    const limit = parsePositiveInt(query.limit, 10, 100);
    const offset = parseOffset(query.offset);
    const mode = parseSearchMode(query.mode);
    if (!mode) {
      set.status = 400;
      return { error: 'Invalid search mode. Expected one of: hybrid, fts, vector' };
    }
    const retrieval = parseSearchRetrievalMode(query.retrieval);
    if (!retrieval.ok) {
      set.status = 400;
      return { error: retrieval.error };
    }
    const asOf = parseAsOf(query.asOf);
    if (!asOf.ok) {
      set.status = 400;
      return { error: asOf.error };
    }
    const cwd = query.cwd;
    const parsedModel = parseOptionalSearchModel(query.model);
    if (!parsedModel.ok) {
      set.status = 400;
      return { error: parsedModel.error };
    }
    const model = parsedModel.value;
    let space: Space | null;
    try { space = parseSpace(query.space); }
    catch (error) { set.status = 400; return { error: (error as Error).message }; }
    const sort = parseSearchSort(query.sort);
    if (!sort) {
      set.status = 400;
      return { error: 'Invalid sort. Expected one of: relevance, tier, newest' };
    }
    // All spaces pulls offset + a page from every tenant into memory: a bounded offset keeps one call bounded.
    if (allSpacesActive() && offset > ALL_SPACES_MAX_OFFSET) {
      set.status = 400;
      return { error: `offset above ${ALL_SPACES_MAX_OFFSET} is not served for an all-spaces search` };
    }
    const tierPlan = planTierSearch(loadTiers(getSetting), query.tier, sort, !asOf.value);
    const ftsTiers = tierPlan.explicit && !tierPlan.supersededAsked ? [...(tierPlan.allowed ?? [])] : null;
    // The tier layer (fold superseded hits, drop hidden tiers, boost, sort) and a space filter run on a wider page, then cut back:
    // rows from other spaces or hidden tiers never fill the page.
    // All spaces is one SQL query (all-spaces.ts): its pool reaches the page, so offset 200+ is not an empty page.
    const fetchLimit = allSpacesActive() ? offset + Math.min(limit * 4, WIDEST_POOL) : Math.min(limit * 4 + offset, WIDEST_POOL);
    const fetchOffset = 0;

    const augmentedQ = augmentQueryWithAcronyms(sanitizedQ);
    /** The search as it is without the words of a Thai question: the pool of `depth` rows through the space filter and the tier layer. */
    const firstList = async (depth: number) => {
      // X-Oracle-Tenant: * (Studio's Everything, #3299): keyword search over every tenant, each hit with its tenant.
      const tenantResult = allSpacesActive()
        ? handleAllSpacesSearch(augmentedQ, mode, type, depth, fetchOffset, asOf.value, filters)
        : await handleTenantHybridSearch(augmentedQ, type, depth, fetchOffset, mode, asOf.value, filters, model);
      const result = tenantResult ?? await handleSearch(augmentedQ, type, depth, fetchOffset, mode, undefined, cwd, model, ftsTiers, filters);
      const pool = result.results as unknown as Pool;
      const inSpace = space ? filterBySpace(sqlite, pool, space) : pool;
      const inTier = applyTierSearch(sqlite, inSpace, tierPlan);
      // A space narrows the count to what it holds; the tier layer only takes away what it removed from the pool.
      const total = space ? inTier.length : Math.max(inTier.length, result.total - (pool.length - inTier.length));
      const matched = result.total;
      const keywordOnly = mode === 'fts' || result.vectorAvailable === false;
      return {
        result, tenantResult, inTier, total, matched, keywordOnly,
        // Nothing was cut off: the widest pool, or a keyword answer smaller than its pool.
        complete: depth === WIDEST_POOL || (keywordOnly && pool.length < depth && matched <= pool.length),
        inTime: () => (asOf.value && !tenantResult ? filterResultsAsOf(sqlite, inTier as Array<Record<string, unknown>>, asOf.value) as Pool : inTier),
      };
    };
    /** The notes that hold only words of a one-run Thai question (src/search/thai-words.ts); none when keywords were not searched. */
    const thaiWords = (question: string, { tenantResult, keywordOnly, matched }: Awaited<ReturnType<typeof firstList>>) => {
      const everySpace = allSpacesActive();
      if (mode === 'vector' && (!keywordOnly || (VECTOR_URL && !tenantResult))) return [];
      if (everySpace && matched > WIDEST_POOL) return []; // its pages go on past any pool: that many exact matches need no words
      return thaiWordHits(sqlite, thaiWordsMatch(question, commonTerms(sqlite)), {
        filters: tenantResult ? filters : withCwdProject(filters, detectProject(cwd)), plan: tierPlan, asOfMs: asOf.value, everySpace,
        only: space && spaceClause(space), onePerFile: !tenantResult,
      }).map(({ origin: _origin, ...hit }) => hit);
    };

    try {
      const started = Date.now();
      const base = await firstList(fetchLimit);
      const { result, tenantResult, inTier } = base;
      // The tenant branch answers every MCP search (the proxy sends X-Oracle-Tenant) and used to skip search_log:
      // 56 rows in four months against 872 document_access rows (docs/memory-observability/SPEC.md).
      // Not an all-spaces search: search_log rows belong to one tenant, and this one holds every tenant's ids and
      // snippets; filed under 'default' it would show them to anyone who reads only that space (GET /api/logs).
      if (tenantResult && !allSpacesActive()) {
        logSearch(sanitizedQ, type, tenantResult.mode, tenantResult.total, Date.now() - started,
          tenantResult.results as unknown as Parameters<typeof logSearch>[5], projectLabel(filters) ?? undefined);
      }
      const words = thaiWords(augmentedQ, base);
      // An as-of read of the default space filters after the cut, which leaves holes in its pages; with more notes to
      // append behind them the filter goes first, so the pages join up.
      const listed = words.length ? base.inTime() : inTier;
      result.results = listed.slice(offset, offset + limit) as unknown as typeof result.results;
      result.limit = limit; // the page the caller asked for, not the wider one fetched
      result.offset = offset;
      result.total = base.total;
      if (asOf.value && !tenantResult) {
        result.results = filterResultsAsOf(
          sqlite,
          result.results as unknown as Array<Record<string, unknown>>,
          asOf.value,
        ) as unknown as typeof result.results;
        result.total = result.results.length;
      }
      result.results = rerankByEntityLinks(sqlite, result.results, augmentedQ, currentTenantId());
      if (words.length) {
        // Where the first list ends, and its total, must not depend on the page: read it whole when this page's pool was cut.
        const whole = base.complete ? base : await unlogged(() => firstList(WIDEST_POOL));
        const joined = appendWordHits(result.results as Pool, whole.inTime(), words, offset, limit, !tenantResult);
        result.results = joined.page as unknown as typeof result.results;
        result.total = (asOf.value && !tenantResult ? whole.inTime().length : whole.total) + joined.added;
      }
      attachSupersedeStatus(sqlite, result.results as unknown as Array<Record<string, unknown>>);
      const warnings = [
        ...(typeof result.warning === 'string' && result.warning.trim() ? [result.warning.trim()] : []),
        ...supersedeWarnings(result.results as unknown as Array<Record<string, unknown>>),
      ];
      const compact = retrieval.mode === 'compact-summary'
        ? compactSearchResults(result.results as unknown as Array<Record<string, unknown>>, sanitizedQ)
        : null;
      if (compact) result.results = compact.results as unknown as typeof result.results;
      const metadata = compact ? { metadata: { ...('metadata' in result ? result.metadata as object : {}), retrieval: compact.metadata } } : {};
      return { ...result, ...metadata, ...(hasFilters(filters) ? { filters: describeFilters(filters) } : {}), query: sanitizedQ, ...(warnings.length ? { warnings: [...new Set(warnings)] } : {}), ...asOfResponse(asOf.value) };
    } catch {
      set.status = 400;
      return { results: [], total: 0, query: sanitizedQ, error: 'Search failed' };
    }
  },
  {
    query: SearchQuery,
    detail: {
      tags: ['search'],
      menu: { group: 'main', path: '/search', order: 10 },
      summary: 'Hybrid search over oracle docs: filter by type(s), project(s), org and tag; optional asOf valid-time filtering',
    },
  },
));
