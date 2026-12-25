/**
 * `model=multi`: ask every enabled collection, skip the ones that cannot answer, fuse the rest by rank (#3176).
 * Used by the HTTP path (src/server/vector-operations.ts) and the MCP path (src/tools/search/vector.ts), so both
 * fuse the same way. The collection reads are injected: the orchestration is tested with fake collections.
 */
import { fuseByRank, type Fused, type FusableResult } from './rrf.ts';

/** What one collection did in a multi search. `skipped` says why it gave nothing: unreachable, off, or no rows. */
export interface ModelOutcome { key: string; hits: number; skipped?: string }

export interface MultiSearchOutput<T extends FusableResult> {
  results: Array<Fused<T>>;
  models: ModelOutcome[];
  /** The error of every collection that threw, in key order. */
  failures: unknown[];
}

export interface MultiSearchDeps<T extends FusableResult> {
  /** Hits of one collection, best first. Throwing (store unreachable, index missing) skips that collection. */
  searchOne: (key: string) => Promise<T[]>;
  /** Called for a collection that answered with no hits: its rows, to tell an empty one from a query that matched nothing. */
  rows?: (key: string) => Promise<number>;
}

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export async function searchEveryModel<T extends FusableResult>(keys: string[], deps: MultiSearchDeps<T>): Promise<MultiSearchOutput<T>> {
  const settled = await Promise.allSettled(keys.map((key) => deps.searchOne(key)));
  const models: ModelOutcome[] = [];
  const failures: unknown[] = [];
  const lists: Array<{ key: string; results: T[] }> = [];
  for (const [i, outcome] of settled.entries()) {
    const key = keys[i];
    if (outcome.status === 'rejected') {
      failures.push(outcome.reason);
      models.push({ key, hits: 0, skipped: reason(outcome.reason) });
    } else if (outcome.value.length > 0) {
      lists.push({ key, results: outcome.value });
      models.push({ key, hits: outcome.value.length });
    } else {
      const empty = await deps.rows?.(key).then((n) => n === 0, () => false);
      models.push(empty ? { key, hits: 0, skipped: 'empty' } : { key, hits: 0 });
    }
  }
  return { results: fuseByRank(lists), models, failures };
}
