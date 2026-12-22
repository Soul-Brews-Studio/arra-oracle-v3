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
import { attachSupersedeStatus, supersedeWarnings } from '@/search/supersede-status.ts';
import { handleSearch } from '@/server/handlers.ts';
import { logSearch } from '@/server/logging.ts';
import { asOfResponse } from './asof.ts';
import { SearchQuery } from './model.ts';
import { parseOptionalSearchModel } from './model-key.ts';
import { parseOffset, parsePositiveInt, parseSearchMode } from './query.ts';
import { handleTenantHybridSearch } from './tenant-hybrid.ts';
import { handleAllSpacesSearch } from './all-spaces.ts';
import { filterBySpace, parseSpace, type Space } from '@/arra/space.ts';
import { applyTierSearch, parseSearchSort, planTierSearch } from '@/tiers/search.ts';
import { loadTiers } from '@/tiers/store.ts';
import { parseSearchFilters, projectLabel, typeLabel, describeFilters, hasFilters } from '@/search/filters.ts';
import { attachRowFields } from '@/search/row-fields.ts';
import { hasWhoSaid } from '@/search/who-said.ts';
import { route } from '../route.ts';

const ALL_SPACES_MAX_OFFSET = 10_000;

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

    // type, project(s), org, tag and who said it: the same parser as the MCP tool (src/search/filters.ts); a bad type or org is a 400.
    const parsedFilters = parseSearchFilters({ type: query.type, project: query.project, org: query.org, tag: query.tag, match: query.match,
      said_by: query.said_by, room: query.room, said_after: query.said_after, said_before: query.said_before });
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
    const tierPlan = planTierSearch(loadTiers(getSetting), query.tier, sort, !asOf.value && !hasWhoSaid(filters)); // no fold: a successor may be someone else's words
    const ftsTiers = tierPlan.explicit && !tierPlan.supersededAsked ? [...(tierPlan.allowed ?? [])] : null;
    // The tier layer (fold superseded hits, drop hidden tiers, boost, sort) and a space filter run on a wider page, then cut back:
    // rows from other spaces or hidden tiers never fill the page.
    // All spaces is one SQL query (all-spaces.ts): its pool reaches the page, so offset 200+ is not an empty page.
    const fetchLimit = allSpacesActive() ? offset + Math.min(limit * 4, 200) : Math.min(limit * 4 + offset, 200);
    const fetchOffset = 0;

    try {
      const augmentedQ = augmentQueryWithAcronyms(sanitizedQ);
      const started = Date.now();
      // X-Oracle-Tenant: * (Studio's Everything, #3299): keyword search over every tenant, each hit with its tenant.
      const tenantResult = allSpacesActive()
        ? handleAllSpacesSearch(augmentedQ, mode, type, fetchLimit, fetchOffset, asOf.value, filters)
        : await handleTenantHybridSearch(augmentedQ, type, fetchLimit, fetchOffset, mode, asOf.value, filters, model);
      // The tenant branch answers every MCP search (the proxy sends X-Oracle-Tenant) and used to skip search_log:
      // 56 rows in four months against 872 document_access rows (docs/memory-observability/SPEC.md).
      // Not an all-spaces search: search_log rows belong to one tenant, and this one holds every tenant's ids and
      // snippets; filed under 'default' it would show them to anyone who reads only that space (GET /api/logs).
      if (tenantResult && !allSpacesActive()) {
        logSearch(sanitizedQ, type, tenantResult.mode, tenantResult.total, Date.now() - started,
          tenantResult.results as unknown as Parameters<typeof logSearch>[5], projectLabel(filters) ?? undefined);
      }
      const result = tenantResult ?? await handleSearch(augmentedQ, type, fetchLimit, fetchOffset, mode, undefined, cwd, model, ftsTiers, filters);
      const pool = result.results as unknown as Array<{ id?: string; score?: number }>;
      const inSpace = space ? filterBySpace(sqlite, pool, space) : pool;
      const inTier = applyTierSearch(sqlite, inSpace, tierPlan);
      result.results = inTier.slice(offset, offset + limit) as unknown as typeof result.results;
      result.limit = limit; // the page the caller asked for, not the wider one fetched
      result.offset = offset;
      // A space narrows the count to what it holds; the tier layer only takes away what it removed from the pool.
      result.total = space ? inTier.length : Math.max(inTier.length, result.total - (pool.length - inTier.length));
      if (asOf.value && !tenantResult) {
        result.results = filterResultsAsOf(
          sqlite,
          result.results as unknown as Array<Record<string, unknown>>,
          asOf.value,
        ) as unknown as typeof result.results;
        result.total = result.results.length;
      }
      result.results = rerankByEntityLinks(sqlite, result.results, augmentedQ, currentTenantId());
      attachSupersedeStatus(sqlite, result.results as unknown as Array<Record<string, unknown>>);
      attachRowFields(sqlite, result.results as unknown as Array<Record<string, unknown>>);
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
      summary: 'Hybrid search over oracle docs: filter by type(s), project(s), org, tag and who said it; optional asOf valid-time filtering',
    },
  },
));
