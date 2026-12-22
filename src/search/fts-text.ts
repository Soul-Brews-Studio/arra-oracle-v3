const thaiWords = new Intl.Segmenter('th', { granularity: 'word' });
const thaiRun = /\p{Script=Thai}+/gu;
const wordCharacter = /[\p{L}\p{N}\p{M}]/u;

/** Only Thai runs change; preserve punctuation, whitespace and combining marks. */
export function segmentThaiText(text: string): string {
  return text.replace(thaiRun, (run, offset: number) => {
    const words = Array.from(thaiWords.segment(run), ({ segment }) => segment).join(' ');
    const before = offset > 0 && wordCharacter.test(text[offset - 1]) ? ' ' : '';
    const end = offset + run.length;
    const after = end < text.length && wordCharacter.test(text[end]) ? ' ' : '';
    return before + words + after;
  });
}

/** Quoted Thai runs are phrases, including fragments produced by unicode61 at marks. */
export function ftsQueryTerms(query: string): string[] {
  const clean = query.replace(/<[^>]*>/g, ' ')
    // NFKC decomposes Thai SARA AM; the index keeps its original spelling.
    .replace(/[^\p{Script=Thai}]+/gu, (run) => run.normalize('NFKC'));
  const terms = clean.match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];
  return terms.flatMap((term) => term.match(/\p{Script=Thai}+|[^\p{Script=Thai}]+/gu) ?? [])
    .filter((term) => /[\p{L}\p{N}]/u.test(term))
    .map((term) => `"${segmentThaiText(term)}"`);
}

/**
 * The quoted phrase of a question that is ONE Thai run of several words, else null (#3436). English, a number, a second
 * run or any other term makes it null: that question is searched and ranked exactly as before.
 */
export function soleThaiPhrase(query: string): string | null {
  const terms = ftsQueryTerms(query);
  return terms.length === 1 && /^"[\p{Script=Thai}]+( [\p{Script=Thai}]+)+"$/u.test(terms[0]) ? terms[0] : null;
}

/**
 * The words of a soleThaiPhrase, as quoted terms: the same cut as the index, because the phrase's spaces are
 * segmentThaiText's. One-character segments (ๆ, a stray letter) say nothing.
 */
export function thaiWordTerms(phrase: string): string[] {
  return [...new Set(phrase.slice(1, -1).split(' '))].filter((word) => [...word].length > 1).map((word) => `"${word}"`);
}

/** The common-term test for searches that had none before the Thai words: it applies to one Thai run only (#3436). */
export function commonThaiWords(query: string, isCommon?: (term: string) => boolean): ((term: string) => boolean) | undefined {
  return soleThaiPhrase(query) ? isCommon : undefined;
}
