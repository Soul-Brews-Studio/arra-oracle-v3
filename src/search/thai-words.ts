/**
 * The words of a question that is one Thai run (#3436).
 *
 * Thai has no spaces, so a whole question is one phrase and finds only a note with that exact sentence. For such a
 * question a second keyword search asks for its WORDS, and the notes it finds are appended after the surface's own
 * answer, when that answer has finished all its fusing, boosting, folding and sorting. So the answer without the words
 * is always the first part of the list, and no later step can move a words-only note into it. Any other question
 * (`thaiWordsMatch` is null) takes no part of this.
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

const MAX_WORDS = 8;
/** The best words-only notes read per search, whatever the page: so their number, and the total, is the same on every page. */
export const WORDS_POOL = 100;

/** The quoted phrase of a question that is ONE Thai run of several words, else null: English, a number or a second run make it null. */
export function soleThaiPhrase(query: string): string | null {
  const terms = ftsQueryTerms(query);
  return terms.length === 1 && /^"\p{Script=Thai}+( \p{Script=Thai}+)+"$/u.test(terms[0]) ? terms[0] : null;
}

/**
 * The MATCH text for notes that hold a word of the question but not the whole phrase (the first search has those), or
 * null when there is nothing to add. One-character segments and words in very many documents say nothing. The longest
 * words are asked first, because the common test is one count query per new word and a pasted page has hundreds.
 */
export function thaiWordsMatch(query: string, isCommon: (term: string) => boolean): string | null {
  const phrase = soleThaiPhrase(query);
  if (!phrase) return null;
  const words = [...new Set(phrase.slice(1, -1).split(' '))].filter((word) => [...word].length > 1);
  const kept = new Set<string>();
  for (const word of [...words].sort((a, b) => [...b].length - [...a].length)) {
    if (kept.size >= MAX_WORDS) break;
    if (!isCommon(word)) kept.add(word);
  }
  if (!kept.size) return null;
  return `(${words.filter((word) => kept.has(word)).map((word) => `"${word}"`).join(' OR ')}) NOT ${phrase}`;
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

/** The words-only notes the request may see, best bm25 first, equal ranks by id (or in the order `sort` asks for). */
export function thaiWordHits(sqlite: Database, match: string | null, request: WordsRequest): WordHit[] {
  if (!match) return [];
  const { filters, plan, asOfMs, everySpace, only } = request;
  const tenant = currentTenantId();
  const hidden = notPrivateSql('d');
  const space = everySpace ? { sql: `1=1 ${hidden.clause}`, params: hidden.params }
    : tenant && tenant !== 'default' ? spaceSql('d.tenant_id', tenant) : defaultSpaceSql('d');
  const scoped = filterSql(filters, 'd');
  const tiers = plan.explicit && !plan.supersededAsked ? [...(plan.allowed ?? [])] : [];
  const where = [space.sql, ...(only ? [only.sql] : []), ...(tiers.length ? [`d.tier IN (${tiers.map(() => '?').join(',')})`] : []),
    ...(asOfMs ? [BI_TEMPORAL_WHERE] : [])].map((clause) => `(${clause})`).join(' AND ') + scoped.sql;
  const params = [...space.params, ...(only?.params ?? []), ...tiers, ...(asOfMs ? biTemporalParams(asOfMs) : []), ...scoped.params];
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
    console.warn('[FTS5] the word search of a Thai question failed:', error instanceof Error ? error.message : String(error));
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

/**
 * One page of `whole` followed by the words-only notes. `whole` is the surface's finished answer without the words;
 * `page` is its own cut of it, kept as it is. The appended part starts where `whole` ends, so a page over the end holds
 * the last notes of the one and the first of the other. Its scores are put below the lowest score of `whole`, for a client
 * that sorts by score.
 */
export function appendWordHits<T extends Listed>(page: T[], whole: T[], words: Array<T & { id: string }>, offset: number, limit: number, onePerFile = false): { page: T[]; added: number } {
  const known = new Set(whole.map((hit) => hit.id));
  let own = words.filter((hit) => !known.has(hit.id));
  if (onePerFile) { const kept = new Set<T>(onePerSourceFile([...whole, ...own])); own = own.filter((hit) => kept.has(hit)); }
  const floor = Math.min(...[...whole, ...page].map((hit) => hit.score ?? 0)); // Infinity when there is no first part
  const lowered = own.map((hit) => (Number.isFinite(floor) ? { ...hit, score: floor * (hit.score ?? 0) / 2 } : hit));
  // The page was cut from a smaller pool than `whole`: when hidden notes left it short, the rest of its share comes from `whole`.
  const shown = new Set(page.map((hit) => hit.id));
  const share = Math.max(0, Math.min(limit, whole.length - offset) - page.length);
  const rest = whole.slice(offset, offset + limit).filter((hit) => !shown.has(hit.id)).slice(0, share);
  const next = lowered.slice(Math.max(0, offset - whole.length), Math.max(0, offset + limit - whole.length));
  return { page: [...page, ...rest, ...next].slice(0, limit), added: own.length };
}
