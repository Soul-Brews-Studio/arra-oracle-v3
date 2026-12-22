/**
 * The answer of GET /api/search as ONE ordered list, and the page cut from it (#3466).
 *
 * The tier layer boosts, folds and sorts a pool of rows. While each page had a pool of its own (4 x limit + offset), a later
 * page was cut from another order: some notes came twice and others never. Now no pool depends on the offset:
 *   relevance     page 1 comes from the pool of 4 x limit rows, as it always did; the rest of the widest pool follows it
 *   newest, tier  the widest pool, sorted
 * The widest pool is the best WIDEST_POOL rows: what matches past it is on no page. `total` is the length of the list, so a
 * client can page to every row it counts; `matched` is how many parts of notes the keywords alone match (keyword-count.ts),
 * before the list keeps one row per file. All spaces is one SQL query and goes on past the pool: each next WIDEST_POOL rows pass the tier layer by
 * themselves and follow in turn, and its `total` still counts the matches.
 */
import { sqlite } from '@/db/index.ts';
import { filterBySpace, type Space } from '@/arra/space.ts';
import { allSpacesActive, currentTenantId } from '@/middleware/tenant.ts';
import { BI_TEMPORAL_JOIN, BI_TEMPORAL_WHERE, biTemporalParams, filterResultsAsOf } from '@/search/bitemporal.ts';
import { commonTerms } from '@/search/common-terms.ts';
import { rerankByEntityLinks } from '@/search/entity-ranking.ts';
import { KEYWORD_COUNT, type Counted, type KeywordCount } from '@/search/keyword-count.ts';
import { projectLabel, withCwdProject, type SearchFilters } from '@/search/filters.ts';
import { shareNearest } from '@/search/nearest.ts';
import { oneList } from '@/search/one-list.ts';
import { oneChunkPerFile } from '@/search/one-per-file.ts';
import { buildTenantFtsQuery, type SearchMode } from '@/search/query.ts';
import { restOf, thaiWordHits, thaiWordsMatch } from '@/search/thai-words.ts';
import { buildFtsQuery, handleSearch } from '@/server/handlers.ts';
import { logSearch, unlogged } from '@/server/logging.ts';
import { detectProject } from '@/server/project-detect.ts';
import { applyTierSearch, type TierSearchPlan } from '@/tiers/search.ts';
import { handleAllSpacesSearch } from './all-spaces.ts';
import { spaceClause } from './space-list.ts';
import { handleTenantHybridSearch } from './tenant-hybrid.ts';

export const WIDEST_POOL = 200;
type Rows = Array<{ id?: string; score?: number }>;

export interface AnswerInput {
  /** The question as asked, and with its acronyms spelled out. */
  asked: string;
  question: string;
  type: string;
  mode: SearchMode;
  model?: string;
  cwd?: string;
  filters: SearchFilters;
  space: Space | null;
  plan: TierSearchPlan;
  asOfMs?: number;
  limit: number;
  offset: number;
}

/**
 * The keyword count of this answer: `space=` and the default space's asOf are applied to the rows after the search (the other
 * reads have asOf in their SQL already), so the count takes the same two clauses in SQL.
 */
function narrowedCount({ space, asOfMs }: AnswerInput, count: KeywordCount | undefined, defaultSpace: boolean) {
  const inSpace = space ? spaceClause(space) : null;
  const asOf = defaultSpace ? asOfMs : undefined;
  if (!count || (!inSpace && !asOf)) return count;
  const clauses = [inSpace?.sql, asOf ? BI_TEMPORAL_WHERE : undefined].filter(Boolean).join(' AND ');
  return count.within(clauses, [...(inSpace?.params ?? []), ...(asOf ? biTemporalParams(asOf) : [])], asOf ? BI_TEMPORAL_JOIN : '');
}

/** One read of the best `depth` rows (`ofFiles`: files, where the list shows one row per file), through the space filter and the tier layer. */
async function readPool(input: AnswerInput, depth: number, ofFiles = false) {
  const { question, type, mode, model, cwd, filters, space, plan, asOfMs } = input;
  const named = plan.explicit && !plan.supersededAsked ? [...(plan.allowed ?? [])] : null;
  // X-Oracle-Tenant: * (Studio's Everything, #3299): keyword search over every tenant, each hit with its tenant.
  const tenantResult = allSpacesActive() ? handleAllSpacesSearch(question, mode, type, depth, 0, asOfMs, filters)
    : await handleTenantHybridSearch(question, type, depth, 0, mode, asOfMs, filters, model);
  const result = tenantResult ?? await handleSearch(question, type, depth, 0, mode, undefined, cwd, model, named, filters, ofFiles);
  const pool = result.results as unknown as Rows;
  const inSpace = space ? filterBySpace(sqlite, pool, space) : pool;
  const inTier = tierLayer(input, inSpace);
  const matched = result.total;
  const keywords = narrowedCount(input, (result as Counted)[KEYWORD_COUNT], !tenantResult);
  // All spaces with space=: its pages go on through every match of that space, so that is what the count narrows to.
  const reachable = space && allSpacesActive() ? keywords?.total ?? 0 : matched;
  return {
    result, tenantResult, inTier, matched, keywords,
    keywordOnly: mode === 'fts' || result.vectorAvailable === false,
    // In one space a space= answer is its pool; else the tier layer only takes away what it removed from the pool.
    total: space && !allSpacesActive() ? inTier.length : Math.max(inTier.length, reachable - (inSpace.length - inTier.length)),
    /** Nothing was cut off: a wider keyword read would hold the same rows. */
    get complete() { return this.keywordOnly && pool.length < depth && matched <= pool.length; },
  };
}
type Read = Awaited<ReturnType<typeof readPool>>;

const boost = (input: AnswerInput, rows: Rows): Rows => rerankByEntityLinks(sqlite, rows as Array<{ id: string }>, input.question, currentTenantId());
/** A sort is the last word on the order, so the entity boost (which orders by score) goes before it, as in oracle_search. */
const tierLayer = (input: AnswerInput, rows: Rows): Rows => applyTierSearch(sqlite, input.plan.sort === 'relevance' ? rows : boost(input, rows), input.plan);

/** The notes that only the words of the question's Thai runs find (src/search/thai-words.ts); none when keywords were not searched. */
function thaiWords({ question, mode, filters, cwd, plan, asOfMs, space }: AnswerInput, { tenantResult, keywordOnly, matched }: Read): Rows {
  const everySpace = allSpacesActive();
  if (mode === 'vector' && !keywordOnly) return [];
  if (everySpace && matched > WIDEST_POOL) return []; // its pages go on past any pool: that many matches need no words
  const isCommon = commonTerms(sqlite);
  const searched = tenantResult ? buildTenantFtsQuery(question) : buildFtsQuery(question, isCommon);
  return thaiWordHits(sqlite, thaiWordsMatch(question, isCommon, searched), {
    filters: tenantResult ? filters : withCwdProject(filters, detectProject(cwd)), plan, asOfMs, everySpace,
    only: space && spaceClause(space), onePerFile: !tenantResult,
  }).map(({ origin: _origin, ...hit }) => hit);
}

/** All spaces past the widest pool, block by block from its end, until the page is filled. The blocks do not depend on the page. */
function furtherBlocks(input: AnswerInput, list: Rows): Rows {
  const { question, mode, type, asOfMs, filters, space, offset, limit } = input;
  let all = list;
  for (let at = WIDEST_POOL; all.length < offset + limit;) {
    const size = Math.ceil((offset + limit - all.length) / WIDEST_POOL) * WIDEST_POOL;
    const rows = handleAllSpacesSearch(question, mode, type, size, at, asOfMs, filters).results as unknown as Rows;
    for (let from = 0; from < rows.length; from += WIDEST_POOL) {
      const block = rows.slice(from, from + WIDEST_POOL);
      all = [...all, ...restOf(all, tierLayer(input, space ? filterBySpace(sqlite, block, space) : block))];
    }
    if (rows.length < size) break;
    at += size;
  }
  return all;
}

/** The page the caller asked for, with the one total, on the search's own response fields. */
export const searchPage = (input: AnswerInput) => shareNearest(WIDEST_POOL, async () => {
  const { limit, offset, plan, asOfMs } = input;
  const started = Date.now();
  const depth = Math.min(limit * 4, WIDEST_POOL);
  const start = await readPool(input, depth);
  const { result, tenantResult } = start;
  // The tenant branch answers every MCP search (the proxy sends X-Oracle-Tenant) and used to skip search_log:
  // 56 rows in four months against 872 document_access rows (docs/memory-observability/SPEC.md).
  // Not an all-spaces search: search_log rows belong to one tenant, and this one holds every tenant's ids and
  // snippets; filed under 'default' it would show them to anyone who reads only that space (GET /api/logs).
  if (tenantResult && !allSpacesActive()) {
    logSearch(input.asked, input.type, tenantResult.mode, tenantResult.total, Date.now() - started,
      tenantResult.results as unknown as Parameters<typeof logSearch>[5], projectLabel(input.filters) ?? undefined);
  }
  // mode=vector with no vector store is a keyword search, and its pool is one of files like any other.
  const ofFiles = !tenantResult && (input.mode !== 'vector' || start.keywordOnly) && oneChunkPerFile();
  const whole = start.complete || (depth === WIDEST_POOL && !ofFiles) ? start : await unlogged(() => readPool(input, WIDEST_POOL, ofFiles));
  // The default space's as-of filter; the other reads have it in their SQL.
  const inTime = (rows: Rows): Rows => (asOfMs && !tenantResult ? filterResultsAsOf(sqlite, rows as Array<Record<string, unknown>>, asOfMs) as Rows : rows);
  const words = thaiWords(input, whole);
  const relevance = plan.sort === 'relevance';
  const first = relevance ? boost(input, inTime(start.inTier.slice(0, limit))) : [];
  const gap = limit - first.length; // what the filters took from page 1: the next best rows fill it, a boost further down does not
  const list = oneList({
    first, whole: inTime(whole.inTier), words, onePerFile: !tenantResult,
    order: relevance ? (rows) => [...boost(input, rows.slice(0, gap)), ...boost(input, rows.slice(gap))] : undefined,
  });
  const page = (rows: Rows) => rows.slice(offset, offset + limit) as unknown as typeof result.results;
  if (allSpacesActive()) {
    const reached = whole.matched > WIDEST_POOL ? furtherBlocks(input, list) : list;
    return { ...result, results: page(reached), total: list.length + whole.total - whole.inTier.length, limit, offset };
  }
  // The counting stops at a cap (fts-count.ts): that is about `matched` here, `total` is exact.
  const { totalCapped: _ofTotal, ...rest } = result as typeof result & { totalCapped?: boolean };
  const { total: found = 0, capped = false } = whole.keywords ?? {};
  const matched = input.mode === 'vector' ? {} : { matched: found, ...(capped ? { matchedCapped: true } : {}) };
  return { ...rest, results: page(list), total: list.length, ...matched, limit, offset };
});
