/**
 * Filters on the vector leg. A vector store ranks by similarity and knows nothing of projects, orgs or concepts, so
 * its hits are checked against `oracle_documents` afterwards; the store is asked for more than the page needs, and
 * asked again, wider, when too few survive, so a narrow filter does not return an empty page while matches exist.
 */
import { MAX_RETRIEVE_DEPTH } from './retrieve-depth.ts';

export const FIRST_FACTOR = 3;
const WIDEN_FACTOR = 4;
const MAX_ROUNDS = 3;
/** Never more than this many hits are asked of a store (and looked up in SQLite) in one round. */
export const MAX_FILTERED_FETCH = MAX_RETRIEVE_DEPTH * 4;

export interface FilteredFetch<R> {
  results: R;
  /** Ids that passed, or null when nothing was checked. */
  allowed: Set<string> | null;
}

/**
 * @param want       how many surviving hits the caller needs
 * @param fetch      asks the store for the `k` nearest
 * @param allowedIds which of these ids pass the filters; null = nothing to check
 * @param widen      whether a filter can drop hits at all (false = ask for exactly `want`)
 */
export async function fetchPastFilters<R extends { ids: string[] }>(
  want: number,
  fetch: (k: number) => Promise<R>,
  allowedIds: ((ids: string[]) => Set<string>) | null,
  widen: boolean,
): Promise<FilteredFetch<R>> {
  let k = widen ? Math.min(MAX_FILTERED_FETCH, want * FIRST_FACTOR) : want;
  for (let round = 1; ; round++) {
    const results = await fetch(k);
    const ids = results.ids ?? [];
    const allowed = allowedIds && ids.length ? allowedIds(ids) : allowedIds ? new Set<string>() : null;
    const kept = allowed ? ids.filter((id) => allowed.has(id)).length : ids.length;
    const exhausted = ids.length < k; // the store had nothing more to give
    if (!widen || kept >= want || exhausted || k >= MAX_FILTERED_FETCH || round >= MAX_ROUNDS) return { results, allowed };
    k = Math.min(MAX_FILTERED_FETCH, k * WIDEN_FACTOR);
  }
}
