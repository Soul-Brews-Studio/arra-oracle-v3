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
 *
 * Thai has no spaces, so a whole question is one phrase and matched only a note with that exact sentence. When the
 * question is one Thai run, each of its words is ORed in beside the phrase (#3436). Every other query is not touched:
 * in "nginx port 8443 ไม่ทำงาน" the words of the filler run counted three times in bm25 (phrase and both words) and put
 * any note that says "ไม่ทำงาน" above the note about nginx.
 */
import { augmentQueryWithAcronyms } from './acronyms.ts';
import { ftsQueryTerms, soleThaiPhrase, thaiWordTerms } from './fts-text.ts';

export interface FtsMatchOptions {
  /** Expand acronyms first (tenant + MCP do; HTTP augments upstream). */
  augment?: boolean;
  /** Max terms kept (HTTP 8, tenant/MCP 32). Thai words get only what the fragments leave free. */
  tokenLimit?: number;
  /**
   * True for a term in so many documents that ORing it in only adds noise ("oracle" in an oracle vault: 407,911
   * of 524,191). When at least one other term is not common, common ones leave the OR clause; phrases keep them.
   * src/search/common-terms.ts decides it from the index (2026-12-08).
   */
  isCommon?: (term: string) => boolean;
}

const quote = (t: string) => `"${t.replace(/"/g, '""')}"`;

/**
 * The `room` longest rare words, in their order. `isRare` is one count query per new word, so the longest are asked
 * first and asking stops when the room is full: a pasted page has hundreds of words.
 */
function longestRare(words: string[], room: number, isRare: (word: string) => boolean): string[] {
  const kept = new Set<string>();
  for (const word of [...words].sort((a, b) => [...b].length - [...a].length)) {
    if (kept.size >= room) break;
    if (isRare(word)) kept.add(word);
  }
  return words.filter((word) => kept.has(word));
}

export function buildFtsMatchQuery(query: string, opts: FtsMatchOptions = {}): string {
  const { augment = false, tokenLimit = 32 } = opts;
  // ftsQueryTerms strips tags, NFKC-normalizes non-Thai text only (NFKC breaks Thai SARA AM)
  // and turns a Thai run into one quoted phrase of segmented words (#3081).
  const source = (augment ? augmentQueryWithAcronyms(query) : query).replace(/<[^>]*>/g, ' ');

  const tokens: string[] = [];
  const phrases: string[] = [];
  for (const chunk of source.split(/\s+/)) {
    const frags = ftsQueryTerms(chunk);
    if (frags.length === 0) continue;
    tokens.push(...frags);
    if (frags.length >= 2) phrases.push(quote(frags.map((f) => f.slice(1, -1)).join(' ')));
  }
  const capped = tokens.slice(0, tokenLimit);
  if (capped.length === 0) return '';
  const isRare = (t: string) => !opts.isCommon?.(t.slice(1, -1));
  // A common Thai word never comes back, even when every word is common: the run's phrase is still searched.
  const run = soleThaiPhrase(source);
  const words = run ? longestRare(thaiWordTerms(run), tokenLimit - capped.length, isRare) : [];
  const terms = [...capped, ...words];
  const rare = terms.filter(isRare);
  const orClause = [...new Set(rare.length ? rare : terms)].join(' OR ');
  const phraseClause = [...new Set(phrases)].join(' OR ');
  return phraseClause ? `${phraseClause} OR ${orClause}` : orClause;
}
