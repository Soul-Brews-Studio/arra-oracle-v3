/**
 * The words of the Thai runs in a question (#3436, #3455).
 *
 * Thai has no spaces, so a run of it is searched as one phrase and finds only a note with that exact text. So a second
 * keyword search asks for the WORDS of every Thai run, also beside English words, and the notes only it finds are appended
 * after the surface's own answer, when that answer has finished all its fusing, boosting, folding and sorting. So the
 * answer without the words is always the first part of the list, and no later step can move a words-only note into it.
 * A question with no Thai run of several words (`thaiWordsMatch` is null) takes no part of this.
 */
import type { Database } from 'bun:sqlite';
import { currentTenantId } from '../middleware/tenant.ts';
import { notPrivateSql } from '../middleware/private-spaces.ts';
import { spaceSql } from '../middleware/space-id.ts';
import { applyTierSearch, type TierSearchPlan } from '../tiers/search.ts';
import { normalizeFtsScore } from '../tools/search/helpers.ts';
import { BI_TEMPORAL_JOIN, BI_TEMPORAL_WHERE, biTemporalParams } from './bitemporal.ts';
import type { SearchFilters } from './filters.ts';
import { defaultSpaceSql, filterSql } from './filters-sql.ts';
import { FTS_MATCH_CONTENT } from './fts-lookup.ts';
import { ftsQueryTerms } from './fts-text.ts';
import { onePerSourceFile } from './one-per-file.ts';
import { parseConcepts } from './query.ts';
import { isoTimestamp } from './timestamp.ts';
import { errorForLog } from '../util/log-text.ts';
import { openRows } from '@/indexer/closed-notes.ts';

const MAX_WORDS = 8;
/** The best words-only notes read per search, whatever the page: so their number, and the total, is the same on every page. */
export const WORDS_POOL = 100;

/**
 * The MATCH text for notes that hold a word of a Thai run in the question and that the first search did not match, or null
 * when there is nothing to add. `searched` is the first search's own MATCH text: a word it asks for by itself adds nothing,
 * and its matches are left out, so no note is counted twice in a total. One-character segments and words in very many
 * documents say nothing. The longest words are asked first, because the common test is one count query per new word and a
 * pasted page has hundreds.
 */
export function thaiWordsMatch(query: string, isCommon: (term: string) => boolean, searched: string): string | null {
  const runs = ftsQueryTerms(query).filter((term) => /^"\p{Script=Thai}/u.test(term));
  const words = [...new Set(runs.flatMap((run) => run.slice(1, -1).split(' ')))]
    .filter((word) => [...word].length > 1 && !searched.includes(`"${word}"`));
  const kept = new Set<string>();
  for (const word of [...words].sort((a, b) => [...b].length - [...a].length)) {
    if (kept.size >= MAX_WORDS) break;
    if (!isCommon(word)) kept.add(word);
  }
  if (!kept.size) return null;
  return `(${words.filter((word) => kept.has(word)).map((word) => `"${word}"`).join(' OR ')}) NOT (${searched})`;
}

export interface WordsRequest {
  filters: SearchFilters;
  plan: TierSearchPlan;
  asOfMs?: number;
  /** An all-spaces read: every space but the private ones, and each hit names its space. Else the request's space. */
  everySpace?: boolean;
  /** One more clause on `d` (self, or one hub's notes). */
  only?: { sql: string; params: string[] } | null;
  /** The surface shows one result per file. */
  onePerFile?: boolean;
}

export interface WordHit {
  id: string; type: string; content: string; source_file: string; concepts: string[]; project?: string | null;
  tenant?: string; origin?: string | null; valid_time?: string | null; valid_until?: string | null; source: 'fts'; score: number;
}
type Row = Record<string, any> & { id: string; rank: number };

/**
 * What applyTierSearch will drop, dropped inside the query: after its LIMIT, a hidden tier with many matches (archive, dream)
 * would fill the pool and leave the notes the caller may see out. A superseded note stays while it leads to its successor.
 */
function tierSql(plan: TierSearchPlan): { sql: string; params: string[] } {
  const params = [...(plan.explicit ? plan.allowed ?? [] : plan.excluded)];
  const inTiers = params.length ? `d.tier ${plan.explicit ? '' : 'NOT '}IN (${params.map(() => '?').join(',')})` : plan.explicit ? '0' : '1';
  const superseded = plan.supersededAsked || (!plan.explicit && plan.fold);
  return { sql: superseded ? `d.superseded_by IS NOT NULL OR ${inTiers}` : inTiers, params };
}

/** The words-only notes the request may see, best bm25 first, equal ranks by id (or in the order `sort` asks for). */
export function thaiWordHits(sqlite: Database, match: string | null, request: WordsRequest): WordHit[] {
  if (!match) return [];
  const { filters, plan, asOfMs, everySpace, only } = request;
  const tenant = currentTenantId();
  const hidden = notPrivateSql('d');
  const space = everySpace ? { sql: `1=1 ${hidden.clause}`, params: hidden.params }
    : tenant && tenant !== 'default' ? spaceSql('d.tenant_id', tenant) : defaultSpaceSql('d');
  const scoped = filterSql(filters, 'd');
  const tiers = tierSql(plan);
  const where = [space.sql, ...(only ? [only.sql] : []), tiers.sql,
    ...(asOfMs ? [BI_TEMPORAL_WHERE] : [])].map((clause) => `(${clause})`).join(' AND ') + scoped.sql + openRows(sqlite);
  const params = [...space.params, ...(only?.params ?? []), ...tiers.params, ...(asOfMs ? biTemporalParams(asOfMs) : []), ...scoped.params];
  const join = asOfMs ? BI_TEMPORAL_JOIN : '';
  const owner = (row: Row) => ({ project: row.project, origin: row.origin, ...(everySpace ? { tenant: row.tenant_id } : {}) });

  let rows: Row[];
  try {
    // ORDER BY rank alone: FTS5 then returns the rows in that order. A second sort key makes SQLite read every match.
    rows = sqlite.prepare(`
      SELECT f.id, ${FTS_MATCH_CONTENT} AS content, d.type, d.source_file, d.concepts, d.project, d.origin, d.tenant_id, rank
             ${asOfMs ? ', d.valid_time, COALESCE(s.valid_time, d.superseded_at) AS valid_until' : ''}
      FROM oracle_fts f JOIN oracle_documents d ON f.id = d.id ${join}
      WHERE oracle_fts MATCH ? AND ${where}
      ORDER BY rank LIMIT ?`).all(match, ...params, WORDS_POOL) as Row[];
  } catch (error) {
    console.warn('[FTS5] the word search of a Thai question failed:', errorForLog(error));
    return [];
  }
  rows.sort((a, b) => a.rank - b.rank || (a.id < b.id ? -1 : 1));
  const hits = rows.map((row): WordHit => ({
    id: row.id, type: row.type, content: row.content, source_file: row.source_file, concepts: parseConcepts(row.concepts), ...owner(row),
    ...(asOfMs ? { valid_time: isoTimestamp(row.valid_time), valid_until: isoTimestamp(row.valid_until) } : {}),
    source: 'fts', score: normalizeFtsScore(row.rank),
  }));
  // No tier boost here: the order is the words' own rank.
  const visible = applyTierSearch(sqlite, request.onePerFile ? onePerSourceFile(hits) : hits, { ...plan, boost: new Set() });
  // A superseded note is shown as its successor, which was not searched: it must pass the request's filters too.
  const found = new Set(rows.map((row) => row.id));
  const strangers = visible.filter((hit) => !found.has(hit.id)).map((hit) => hit.id);
  if (!strangers.length) return visible;
  const passed = new Map((sqlite.prepare(`SELECT d.id, d.project, d.origin, d.tenant_id FROM oracle_documents d ${join}
    WHERE d.id IN (${strangers.map(() => '?').join(',')}) AND ${where}`).all(...strangers, ...params) as Row[]).map((row) => [row.id, row]));
  return visible.flatMap((hit) => found.has(hit.id) ? [hit] : passed.has(hit.id) ? [{ ...hit, ...owner(passed.get(hit.id)!) }] : []);
}

type Listed = { id?: string; score?: number };

/** The rows of `more` that `list` does not hold yet, by id and, on a surface that shows one result per file, by file. */
export function restOf<T extends Listed>(list: T[], more: T[], onePerFile = false): T[] {
  const known = new Set(list.map((hit) => hit.id));
  const rest = more.filter((hit) => !known.has(hit.id));
  if (!onePerFile) return rest;
  const kept = new Set<T>(onePerSourceFile([...list, ...rest]));
  return rest.filter((hit) => kept.has(hit));
}

/**
 * The words-only notes that come after `list`, the surface's finished answer without them. Their scores are put below the
 * lowest score of `list`, for a client that sorts by score; after an empty list they keep their own.
 */
export function wordsAfter<T extends Listed>(list: T[], words: T[], onePerFile = false): T[] {
  const own = restOf(list, words, onePerFile);
  if (!list.length) return own;
  const floor = Math.min(...list.map((hit) => hit.score ?? 0));
  return own.map((hit) => ({ ...hit, score: floor * (hit.score ?? 0) / 2 }));
}
