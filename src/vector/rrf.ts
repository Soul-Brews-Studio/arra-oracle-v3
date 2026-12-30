/**
 * Reciprocal rank fusion for `model=multi` (#3176).
 *
 * Two collections do not score on one scale (bge-m3 and gemma-ane top-10 overlap is 0.347), so the raw
 * similarity of one model says nothing about the other's. Only each model's own ORDER is comparable:
 * score(doc) = sum over the models that found it of 1 / (k + rank_in_model), rank starting at 1.
 * A document two models both found beats one found by a single model at the same rank.
 */
export const RRF_K = 60;

export interface FusableResult { id: string; score?: number; model?: string }

export interface RankedList<T extends FusableResult> {
  /** The collection key. */
  key: string;
  /** Best hit first, the order the collection returned them in. */
  results: T[];
}

export type Fused<T extends FusableResult> = T & {
  /** 0-1: the RRF sum over the most a document could get from these lists (first in every list = 1). */
  score: number;
  /** The unnormalized sum. */
  rrf_score: number;
  /** Which collections found it, best rank first. */
  models: string[];
  /** Its 1-based rank in each of those collections. */
  ranks: Record<string, number>;
  model: string;
};

interface Entry<T> { hit: T; bestRank: number; sum: number; ranks: Record<string, number>; firstList: number }

export function fuseByRank<T extends FusableResult>(lists: RankedList<T>[], k: number = RRF_K): Fused<T>[] {
  const ceiling = Math.max(1, lists.length) / (k + 1);
  const byDoc = new Map<string, Entry<T>>();
  lists.forEach((list, listIndex) => {
    list.results.forEach((hit, index) => {
      const rank = index + 1;
      const entry = byDoc.get(hit.id);
      if (!entry) {
        byDoc.set(hit.id, { hit, bestRank: rank, sum: 1 / (k + rank), ranks: { [list.key]: rank }, firstList: listIndex });
      } else if (!(list.key in entry.ranks)) { // a collection that lists a document twice counts once
        entry.sum += 1 / (k + rank);
        entry.ranks[list.key] = rank;
        if (rank < entry.bestRank) { entry.hit = hit; entry.bestRank = rank; } // the text and distance of its best placing
      }
    });
  });
  const listOrder = (key: string) => lists.findIndex((l) => l.key === key);
  return [...byDoc.values()]
    .sort((a, b) => b.sum - a.sum || a.bestRank - b.bestRank || a.firstList - b.firstList)
    .map((e) => {
      const models = Object.keys(e.ranks).sort((a, b) => e.ranks[a] - e.ranks[b] || listOrder(a) - listOrder(b));
      return { ...e.hit, score: e.sum / ceiling, rrf_score: e.sum, models, ranks: e.ranks, model: models[0] } as Fused<T>;
    });
}
