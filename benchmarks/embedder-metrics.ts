/** Pure helpers for benchmarks/embedder-compare.ts: no I/O, so tests/benchmarks/embedder-*.test.ts can pin each one. */

/** A seeded generator (mulberry32): the same seed gives the same sequence, which makes a run repeatable. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length !== b.length) throw new Error(`cosine: vectors differ in length (${a.length} vs ${b.length})`);
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i += 1) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na === 0 || nb === 0 ? 0 : dot / Math.sqrt(na * nb);
}

/**
 * 1-based rank of `scores[target]` among all scores. Ties count against it (a rank is only as good as the
 * number of candidates that score at least as high), so identical vectors cannot flatter a service.
 */
export function rankOf(scores: ArrayLike<number>, target: number): number {
  let rank = 1;
  for (let i = 0; i < scores.length; i += 1) if (i !== target && scores[i] >= scores[target]) rank += 1;
  return rank;
}

/** Share of ranks that are within the first k. */
export function recallAtK(ranks: number[], k: number): number {
  return ranks.length === 0 ? 0 : ranks.filter((r) => r <= k).length / ranks.length;
}

/** Mean reciprocal rank: the average of 1 / rank. */
export function meanReciprocalRank(ranks: number[]): number {
  return ranks.length === 0 ? 0 : ranks.reduce((sum, r) => sum + 1 / r, 0) / ranks.length;
}

/** Indexes of the k highest scores, best first; equal scores keep the lower index first. */
export function topK(scores: ArrayLike<number>, k: number): number[] {
  return Array.from({ length: scores.length }, (_, i) => i).sort((a, b) => scores[b] - scores[a] || a - b).slice(0, k);
}

/** How many of two top-k lists are shared, as a share of k (1 = the same set, 0 = nothing in common). */
export function overlapAtK(a: number[], b: number[], k: number): number {
  const first = new Set(a.slice(0, k));
  return b.slice(0, k).filter((i) => first.has(i)).length / k;
}

/** Nearest-rank percentile of unsorted values (p in 0..100). */
export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((x, y) => x - y);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))];
}

export const PASSAGE_CHARS = 1500;
export const QUERY_CHARS = 300;

/**
 * One document into a passage and a query taken from a different part of it. A text of 1,800+ characters gives
 * passage = chars 0-1500 and query = chars 1500-1800. A shorter one keeps its last third (at most 300 characters) as
 * the query and the rest (at most 1,500) as the passage. The two ranges never overlap.
 */
export function splitPassageQuery(text: string): { passage: string; query: string; passageEnd: number; queryStart: number; queryEnd: number } {
  const length = text.length;
  let queryStart: number, queryEnd: number;
  if (length >= PASSAGE_CHARS + QUERY_CHARS) { queryStart = PASSAGE_CHARS; queryEnd = PASSAGE_CHARS + QUERY_CHARS; }
  else { queryEnd = length; queryStart = length - Math.min(QUERY_CHARS, Math.floor(length / 3)); }
  const passageEnd = Math.min(PASSAGE_CHARS, queryStart);
  return { passage: text.slice(0, passageEnd), query: text.slice(queryStart, queryEnd), passageEnd, queryStart, queryEnd };
}
