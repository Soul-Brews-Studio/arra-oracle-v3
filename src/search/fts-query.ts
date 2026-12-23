/**
 * Shared FTS5 MATCH builder for the three query entry points (HTTP
 * server/handlers.ts, tenant search/query.ts, MCP tools/search/helpers.ts).
 *
 * Tokens split on non-letter/number (no `_`: the index tokenizer is
 * `porter unicode61`, see #2953), are quoted and ORed. An opaque token is a
 * whitespace chunk that fragments into >= 2 sub-tokens (BARB-PAIR-6ACA3E,
 * pane_pid, path/to/file). A bare fragment-OR lets a doc that repeats one
 * fragment outrank the doc holding the exact marker, so each opaque token also
 * gets a contiguous PHRASE clause of its fragments, prepended. The phrase is
 * inert when the fragments are not adjacent, so recall is unchanged; it only
 * lifts the exact-adjacency doc. Queries with no internally-punctuated chunk
 * are byte-identical to the old OR-only output.
 */
import { augmentQueryWithAcronyms, questionAsTyped } from './acronyms.ts';
import { ftsQueryTerms } from './fts-text.ts';

/**
 * How many words and pieces of one question the keyword index is asked for, at every door: GET /api/search, a named space
 * and oracle_search (#3521). It stands here once and no caller can pass another number: the HTTP door had 8 and the tool
 * 32, so a longer question had two keyword lists, and the two doors gave two orders.
 */
export const QUESTION_WORDS = 32;

export interface FtsMatchOptions {
  /** Expand acronyms first (tenant + MCP do; HTTP augments upstream). Once: a question that came spelled out is not spelled out again. */
  augment?: boolean;
  /**
   * True for a term in so many documents that ORing it in only adds noise ("oracle" in an oracle vault: 407,911
   * of 524,191). When at least one other term is not common, common ones leave the OR clause; phrases keep them.
   * src/search/common-terms.ts decides it from the index (2026-12-08).
   */
  isCommon?: (term: string) => boolean;
}

const quote = (t: string) => `"${t.replace(/"/g, '""')}"`;

export function buildFtsMatchQuery(query: string, opts: FtsMatchOptions = {}): string {
  const { augment = false } = opts;
  // ftsQueryTerms strips tags, NFKC-normalizes non-Thai text only (NFKC breaks Thai SARA AM)
  // and turns a Thai run into one quoted phrase of segmented words (#3081).
  const source = (augment ? augmentQueryWithAcronyms(questionAsTyped(query)) : query).replace(/<[^>]*>/g, ' ');

  const tokens: string[] = [];
  const phrases: string[] = [];
  for (const chunk of source.split(/\s+/)) {
    const frags = ftsQueryTerms(chunk);
    if (frags.length === 0) continue;
    tokens.push(...frags);
    if (frags.length >= 2) phrases.push(quote(frags.map((f) => f.slice(1, -1)).join(' ')));
  }
  const capped = tokens.slice(0, QUESTION_WORDS);
  if (capped.length === 0) return '';
  const rare = opts.isCommon ? capped.filter((t) => !opts.isCommon!(t.slice(1, -1))) : capped;
  const orClause = [...new Set(rare.length ? rare : capped)].join(' OR ');
  const phraseClause = [...new Set(phrases)].join(' OR ');
  return phraseClause ? `${phraseClause} OR ${orClause}` : orClause;
}
