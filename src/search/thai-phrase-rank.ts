/**
 * A note that holds the typed Thai words in their order ranks above notes that only hold the words (#3436).
 *
 * ORing the words in beside the phrase is not enough: bm25 favours a short or repetitive note. Measured on 40 other
 * notes: a short note with each of 4 words once scored -16.1, a long note with the exact phrase -3.4. So the rank of
 * a phrase holder is moved below every bm25 value. It scores 1 after normalizeFtsScore, so later merges keep it first.
 * A MATCH string with no multi-word Thai phrase gets the plain rank, as before.
 */
const THAI_PHRASE_BONUS = 1000;

export function thaiPhraseRank(ftsQuery: string, rank = 'rank'): { sql: string; params: string[] } {
  const phrases = (ftsQuery.match(/"[^"]*"/g) ?? []).filter((p) => p.includes(' ') && /\p{Script=Thai}/u.test(p));
  if (!phrases.length) return { sql: rank, params: [] };
  return {
    sql: `(${rank} - ${THAI_PHRASE_BONUS} * (f.rowid IN (SELECT rowid FROM oracle_fts WHERE oracle_fts MATCH ?)))`,
    params: [phrases.join(' OR ')],
  };
}
