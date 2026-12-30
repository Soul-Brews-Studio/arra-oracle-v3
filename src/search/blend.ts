/**
 * The one blend of a keyword list and a meaning list (#3521). GET /api/search, a named space and the oracle_search tool
 * all order a hybrid answer with this function, so the same question gives the same order through every door.
 *
 *   sum          = meaning part + keyword part x share
 *   meaning part = 0.65 x similarity      + 0.35 / (place + 1)        places from 0
 *   keyword part = 0.7  x normalized bm25 + 0.3  / (place + 1)
 *   share        = weight of the question's terms found in the note / weight of ALL the question's terms
 *   term         = a word of two letters or more, or a NAME: a piece with a sign inside (worker-name, import/index,
 *                  30-overrides.json) or a capital inside (distillTrace), as ONE term; its parts are not counted again
 *   weight       = ln(1 + notes / (1 + notes with the term)) ^ 2, a name ten times that; no term is left out
 *
 * Why the share: a note that holds one common word of the question by chance used to get nearly the whole keyword part,
 * and a bonus for "found by both" on top, because the meaning list is 100 to 200 notes long and holds it somewhere. Now it
 * gets a small part of the keyword part and no bonus. The numbers measured with it are in the pull request of #3521.
 *
 * "Found" and "notes with the term" are what the keyword index says, asked with the same phrase: its stemmer, its Thai
 * words. A NAME must also stand in the text as it is typed, signs included, case ignored: the phrase of its parts alone
 * also finds notes that hold the parts side by side (`SQLite/FTS5` and "SQLite FTS5"). Both are about the WHOLE text of a
 * note, whatever a door shows of it, and a count holds only notes the caller may read (common-terms.ts): the space of the
 * request, never another one.
 *
 * With ONE list (mode=fts, mode=vector, a question the other search has no answer to) the sum is that list's part alone, share
 * 1: the order is the list's own. That is the main road for Thai: a question typed without spaces is one phrase to the keyword
 * index and finds no note there. The list's bare scores would not do: two similarities lie 0.02 apart, and what comes after the
 * blend (a boosted tier is x 1.25) is made for the distances of the parts above.
 *
 * `score` is the sum on 0..1 and rises strictly with it: two different sums never become one score (the old cut at 1
 * made every strong note a tie). It is half the sum up to 0.9. A sum cannot pass 2; the tool adds what a pointer hit is
 * worth after the blend (helpers.ts), which can pass it, so what lies above 0.9 is laid on 0.9..1 in a straight line.
 */
import type { Database } from 'bun:sqlite';
import { closedSince, openRows } from '../indexer/closed-notes.ts';
import { spaceSql } from '../middleware/space-id.ts';
import { currentTenantId } from '../middleware/tenant.ts';
import { fullFormsOf, isSpelledOut, questionAsTyped, shortFormsOf } from './acronyms.ts';
import { noteCounts, type NoteCounts } from './common-terms.ts';
import { defaultSpaceSql } from './filters-sql.ts';
import { FTS_ORIGINAL_C1, ftsPartsIn } from './fts-lookup.ts';
import { ftsQueryTerms } from './fts-text.ts';

/** The most terms of one question that are counted: each new term is one count query. A pasted page has hundreds. Names come first. */
export const MAX_TERMS = 32;
/** A name weighs this many times a word of the same rarity. */
export const NAME_WEIGHT = 10;
const KNEE = 0.9;
/** The highest value that can reach `scoreOf`: a full sum (1 when halved) and a full pointer hit (0.35) beside it. */
export const HIGHEST = 1.35;

/** The 0..1 score of half a sum, with what a door adds to it. Strictly rising. */
export function scoreOf(half: number): number {
  return half <= KNEE ? Math.max(0, half) : KNEE + (Math.min(half, HIGHEST) - KNEE) * (1 - KNEE) / (HIGHEST - KNEE);
}

export interface Term { /** lowercased */ text: string; name: boolean; /** the phrase the keyword index is asked with */ match: string }

const segmenter = new Intl.Segmenter('th', { granularity: 'word' });
const RUNS = /\p{Script=Thai}+|[^\p{Script=Thai}\s]+/gu; // a name ends where Thai begins: Thai has no spaces (and its vowel marks are Thai too)
const ENDS = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;       // signs at the ends are not inside: `notes?`, `(import/index)`
const SIGN_INSIDE = /[\p{L}\p{N}][_/#.:@-]+[\p{L}\p{N}]/u; // an apostrophe makes no name: what's, don't
const CAPITAL_INSIDE = /[a-z][A-Z]/;                        // distillTrace, GitHub; not HTTP. Tested on the word as typed.
const phraseOf = (text: string) => { const parts = ftsQueryTerms(text).map((part) => part.slice(1, -1)); return parts.length ? `"${parts.join(' ')}"` : ''; };

/** A name by its phrase. A word by itself or by the other form of an acronym: a note that says "database" holds `DB`, and one that says DB holds `database`. */
const matchOf = (term: { text: string; name: boolean }, question: string) =>
  [term.text, ...(term.name ? [] : [...fullFormsOf(term.text), ...shortFormsOf(term.text, question)])].map(phraseOf).filter(Boolean).join(' OR ');

/**
 * The terms of a question, the one place that says what a term is. A name is ONE term and its parts are no terms of their
 * own; the other terms are the words (Thai is cut into words; a one-character piece says nothing). Each term once, names first.
 */
export function questionTerms(question: string): Term[] {
  const names = new Set<string>();
  const rest = question.replace(RUNS, (run) => {
    const piece = run.replace(ENDS, '');
    if ((!SIGN_INSIDE.test(piece) && !CAPITAL_INSIDE.test(piece)) || isSpelledOut(piece, question)) return run;
    names.add(piece.toLowerCase());
    return ' ';
  });
  const words = [...segmenter.segment(rest.toLowerCase())].filter((part) => part.isWordLike && part.segment.trim().length > 1).map((part) => part.segment);
  return [...[...names].map((text) => ({ text, name: true })), ...[...new Set(words)].filter((text) => !names.has(text)).map((text) => ({ text, name: false }))]
    .map((term) => ({ ...term, match: matchOf(term, question) })).filter((term) => term.match).slice(0, MAX_TERMS);
}

/** What one term weighs in a space of `notes` notes of which `holding` hold it. A term in no note weighs most. */
export const termWeight = (notes: number, holding: number, name: boolean) => Math.log(1 + notes / (1 + holding)) ** 2 * (name ? NAME_WEIGHT : 1);

/**
 * How much of the question's weight a note holds: 1 = every term, near 0 = one common word. `found(term)` says which notes
 * hold a term. A question without any term (one letter, only signs) gives 1: the keyword list keeps its own order.
 */
export function shareOf(terms: Term[], counts: NoteCounts, found: (term: Term) => { has: (id: string) => boolean }): (id: string) => number {
  let weighed: Array<{ weight: number; in: { has: (id: string) => boolean } }> | undefined, all = 0;
  return (id) => {
    if (!weighed) {
      weighed = terms.map((term) => ({ weight: termWeight(counts.notes, counts.holding(term.match, term.name ? term.text : undefined), term.name), in: found(term) }));
      all = weighed.reduce((sum, term) => sum + term.weight, 0);
    }
    return all ? weighed.reduce((sum, term) => (term.in.has(id) ? sum + term.weight : sum), 0) / all : 1;
  };
}

type Index = Pick<Database, 'prepare' | 'filename'>;
const AS_TYPED = `SELECT id AS part FROM oracle_fts_content WHERE id IN (SELECT value FROM json_each(?)) AND instr(lower(${FTS_ORIGINAL_C1}), ?) > 0`;

/**
 * Which of these notes the keyword index finds for a term's phrase: one walk over the term's matches, unranked. The `+` keeps
 * the index from seeking each note by itself, which gives the same notes ten times slower (100,640 notes, 200 in the list:
 * 0.25 against 2.7 ms a word). For a name the text of the rows the phrase finds is read too. Asked anew for every question: a
 * note that was rewritten can stand on the same row number, so what a row held a minute ago says nothing about it now.
 */
function foundAmong(sqlite: Index, ids: string[]): (term: Term) => Set<string> {
  let parts: Map<number, string> | undefined, asked = '';
  return (term) => {
    try {
      if (!parts) {
        parts = new Map();
        for (let i = 0; i < ids.length; i += 500) {
          const slice = ids.slice(i, i + 500);
          for (const row of sqlite.prepare(ftsPartsIn(slice.length)).all(...slice) as Array<{ part: number; id: string }>) parts.set(row.part, row.id);
        }
        asked = JSON.stringify([...parts.keys()]);
      }
      let rows = sqlite.prepare('SELECT rowid AS part FROM oracle_fts WHERE oracle_fts MATCH ? AND +rowid IN (SELECT value FROM json_each(?))')
        .all(term.match, asked) as Array<{ part: number }>;
      // a name: of the rows its phrase finds, those whose text holds it as it is typed
      if (term.name && rows.length) rows = sqlite.prepare(AS_TYPED).all(JSON.stringify(rows.map((row) => row.part)), term.text) as Array<{ part: number }>;
      return new Set(rows.map((row) => parts!.get(row.part)!));
    } catch { return new Set(); } // no keyword index: no keyword hit either
  };
}

/**
 * The share of each of these keyword hits by id, counted in the space of the request, for the question as it was typed: the doors
 * hand it on with its acronyms spelled out, and those words are nothing the asker said. Nothing is asked of the index until a share is.
 * A closed note (closed-notes.ts) is not counted: a score that moves with a word would say that the word stands in one.
 */
export function noteShare(sqlite: Index, question: string, notes: Array<{ id: string }>): (id: string) => number {
  const tenant = currentTenantId();
  const named = !!tenant && tenant !== 'default';
  const space = named ? spaceSql('d.tenant_id', tenant) : defaultSpaceSql('d'), closed = openRows(sqlite as Database);
  return shareOf(questionTerms(questionAsTyped(question)), noteCounts(sqlite, { key: `${named ? tenant : 'default'}${closed && `|${closedSince(sqlite as Database)}`}`, sql: space.sql + closed, params: space.params }), foundAmong(sqlite, notes.map((note) => note.id)));
}

type Listed = { id: string; score?: number };
export interface Blended<K, M> { id: string; keyword?: K; meaning?: M; /** half the sum, before `scoreOf` */ half: number; score: number }

const inUnit = (score: number | undefined) => Math.max(0, Math.min(1, Number(score) || 0));

/**
 * `keyword` and `meaning` best first. A keyword hit may say its `place` among all ranked parts (keyword-pool.ts), else it
 * is its index. `share` is asked for keyword hits only, and only when there is a meaning list to weigh them against. Best
 * first; equal sums keep the order keyword list, then meaning list.
 */
export function blend<K extends Listed & { place?: number }, M extends Listed>(keyword: K[], meaning: M[], share: (id: string) => number): Array<Blended<K, M>> {
  const rows = new Map<string, Blended<K, M> & { sum: number }>();
  keyword.forEach((hit, index) => {
    const part = (0.7 * inUnit(hit.score) + 0.3 / ((hit.place ?? index) + 1)) * (meaning.length ? share(hit.id) : 1);
    rows.set(hit.id, { id: hit.id, keyword: hit, sum: part, half: 0, score: 0 });
  });
  meaning.forEach((hit, index) => {
    const part = 0.65 * inUnit(hit.score) + 0.35 / (index + 1);
    const row = rows.get(hit.id);
    if (row) { row.meaning ??= hit; if (row.meaning === hit) row.sum += part; } else rows.set(hit.id, { id: hit.id, meaning: hit, sum: part, half: 0, score: 0 });
  });
  return [...rows.values()].sort((a, b) => b.sum - a.sum).map(({ sum, ...row }) => ({ ...row, half: sum / 2, score: scoreOf(sum / 2) }));
}

type Row = Listed & { place?: number; source?: string; distance?: number; model?: string; models?: string[]; ranks?: Record<string, number> };

/** The blend as rows of GET /api/search: the keyword hit's row (the meaning hit's when no keyword found it), `source: 'hybrid'` when both did. */
export function blendRows<T extends Row>(keyword: T[], meaning: T[], share: (id: string) => number): T[] {
  return blend(keyword, meaning, share).map(({ keyword: found, meaning: near, score }) => {
    if (!found) return { ...near!, score };
    const { place: _place, ...row } = found;
    if (!near) return { ...row, score } as T;
    return { ...row, score, source: 'hybrid', distance: near.distance, model: near.model, ...(near.models ? { models: near.models, ranks: near.ranks } : {}) } as T;
  });
}
