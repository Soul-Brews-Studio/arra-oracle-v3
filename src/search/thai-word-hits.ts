/**
 * Hybrid search of a question that is one Thai run (#3436): a note found only by one of the run's words comes after
 * every phrase holder and every meaning hit.
 *
 * One shared word such as ต้อง says little, but its keyword score is high (0.7 + 0.3 for the top row in HTTP), so in the
 * plain fusion it passed the best meaning hit whenever that note was in English or used other words. So the fusion gets
 * the phrase holders alone, scored by the phrase's own bm25, as before the words were added; the rest follows below.
 * With no meaning hits at all the keyword order stands.
 *
 * The marks are symbol keys: a spread copies them, JSON never shows them, so no answer grows a field.
 */

/** On a keyword row of such a question: the phrase's own score, or null for a note that only holds words. */
const PHRASE_SCORE = Symbol('thaiPhraseScore');
/** On a fused hit that was placed below the others: no entity boost and no reranker may lift it again. */
const BELOW = Symbol('thaiWordsBelow');

type Marks = { [PHRASE_SCORE]?: number | null; [BELOW]?: true };
type Scored = { id: string; score?: number };
const phraseScore = (row: object): number | null | undefined => (row as Marks)[PHRASE_SCORE];

export function markPhrase<T extends object>(row: T, score: number | null | undefined): T {
  return { ...row, [PHRASE_SCORE]: score };
}

/** The row's mark, for a mapper that builds a new object; `normalize` is the one it uses for the row's own rank. */
export function carryPhraseMark(row: object, normalize: (rank: number) => number): object {
  const rank = phraseScore(row);
  return rank === undefined ? {} : { [PHRASE_SCORE]: rank === null ? null : normalize(rank) };
}

/** True when `keyword` must go through fuseWordHitsLast: rows of a one-run Thai question, and meaning hits to protect. */
export function hasThaiWordHits(keyword: object[], meaning: unknown[]): boolean {
  return meaning.length > 0 && keyword.some((row) => phraseScore(row) !== undefined);
}

export const isBelow = (hit: object): boolean => (hit as Marks)[BELOW] === true;

/** `fuse` is the caller's own fusion; `asHit` gives a keyword row the shape it returns. */
export function fuseWordHitsLast<K extends Scored, R extends Scored>(keyword: K[], fuse: (keyword: K[]) => R[], asHit: (row: K) => R): R[] {
  const holders = keyword.flatMap((row) => {
    const score = phraseScore(row);
    return typeof score === 'number' ? [markPhrase({ ...row, score }, undefined)] : [];
  });
  const first = fuse(holders);
  const placed = new Set(first.map((hit) => hit.id));
  // Half the lowest score, so a boosted tier (x1.25) keeps the order too.
  const top = (first.at(-1)?.score ?? 0) / 2;
  const below = keyword.filter((row) => phraseScore(row) === null && !placed.has(row.id))
    .map((row) => ({ ...asHit(row), score: top * (row.score ?? 0), [BELOW]: true }));
  return [...first, ...below];
}
