/**
 * GET /api/search — hybrid/FTS/vector search with input sanitization.
 */

import { getSetting, sqlite } from '@/db/index.ts';
import { allSpacesActive } from '@/middleware/tenant.ts';
import { allSpacesDenied } from '@/middleware/all-spaces.ts';
import { augmentQueryWithAcronyms } from '@/search/acronyms.ts';
import { parseAsOf } from '@/search/bitemporal.ts';
import { compactSearchResults, parseSearchRetrievalMode } from '@/search/compact-summary.ts';
import { attachSupersedeStatus, supersedeWarnings } from '@/search/supersede-status.ts';
import { searchPage } from './answer.ts';
import { asOfResponse } from './asof.ts';
import { SearchQuery } from './model.ts';
import { parseOptionalSearchModel } from './model-key.ts';
import { parseOffset, parsePositiveInt, parseSearchMode } from './query.ts';
import { parseSpace, type Space } from '@/arra/space.ts';
import { parseSearchSort, planTierSearch } from '@/tiers/search.ts';
import { loadTiers } from '@/tiers/store.ts';
import { parseSearchFilters, typeLabel, describeFilters, hasFilters } from '@/search/filters.ts';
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
    const augmentedQ = augmentQueryWithAcronyms(sanitizedQ);

    try {
      // One ordered list per search, and the page is a slice of it (answer.ts).
      const result = await searchPage({ asked: sanitizedQ, question: augmentedQ, type, mode, model, cwd, filters, space, plan: tierPlan, asOfMs: asOf.value, limit, offset });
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
