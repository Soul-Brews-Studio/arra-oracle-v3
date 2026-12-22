/**
 * `vectors compare-lance` (#3458): the same questions asked of the old store and of the copy, held to the tolerance written
 * in docs/VECTOR-COPY.md. The old answer comes from the sqlite-vec adapter (L2), the new one from the LanceDB adapter (cosine).
 */
import '@/db/sqlite-runtime.ts';
import { LanceDBAdapter } from '../adapters/lancedb.ts';
import { SqliteVecAdapter } from '../adapters/sqlite-vec.ts';
import type { EmbeddingProvider } from '../types.ts';
import { privateRule } from './private-rows.ts';
import { COMPARE_QUESTIONS } from './questions.ts';
import { openSource, sourceCollections, sourceIds, sourceRows, type SourceCollection } from './source.ts';

export const TOLERANCE = { unit: 1e-4, distance: 1e-5, tie: 1e-6, top: 10 };
export interface CompareOptions {
  from: string; db: string; to: string; privateSpaces: string[]; collection?: string;
  embedderFor(collection: SourceCollection): EmbeddingProvider;
  log?: (line: string) => void;
}
export interface CompareReport { collection: string; questions: number; failed: number[]; notUnit: number }
type Hit = { id: string; distance: number };

/** Ranks outside the tolerance. `old` is longer than `fresh` where it can be, so a tie at the last rank is seen. */
export function outside(old: Hit[], fresh: Hit[]): number[] {
  const want = Math.min(TOLERANCE.top, old.length);
  if (fresh.length !== want) return [-1];
  const oldOf = new Map(old.map((hit) => [hit.id, hit.distance]));
  return fresh.flatMap((hit, rank) => {
    const was = old[rank]!, its = oldOf.get(hit.id);
    const near = Math.abs(was.distance - hit.distance) <= TOLERANCE.distance;
    const tied = hit.id === was.id || (its !== undefined && Math.abs(its - was.distance) <= TOLERANCE.tie);
    return near && tied ? [] : [rank];
  });
}

export async function runCompare(options: CompareOptions): Promise<{ ok: boolean; collections: CompareReport[] }> {
  const log = options.log ?? (() => {});
  const source = openSource(options.from);
  const collections: CompareReport[] = [];
  try {
    const rule = privateRule(options.db, options.privateSpaces);
    for (const collection of sourceCollections(source).filter(({ name }) => !options.collection || name === options.collection)) {
      const skipped = new Set<string>();
      let notUnit = 0;
      const { ids } = sourceIds(source, collection);
      for (let i = 0; i < ids.length; i += 2000) {
        for (const row of sourceRows(source, collection, ids.slice(i, i + 2000))) {
          if (rule.leftOut(row.id, row.metadata)) skipped.add(row.id);
          else if (Math.abs(Math.hypot(...row.vector) - 1) > TOLERANCE.unit) notUnit++;
        }
      }
      const embedder = options.embedderFor(collection);
      const vectors = await embedder.embed([...COMPARE_QUESTIONS], 'query');
      const old = new SqliteVecAdapter(collection.name, options.from, embedder), fresh = new LanceDBAdapter(collection.name, options.to, embedder);
      const failed: number[] = [];
      try {
        await old.connect();
        if ((await fresh.getStatsStrict()).count !== ids.length - skipped.size) throw new Error(`${collection.name}: the copy does not hold the rows of the source; run copy-to-lance first`);
        for (const [n, vector] of vectors.entries()) {
          const before = await old.queryByVector(vector, TOLERANCE.top * 2 + skipped.size);
          const asked = before.ids.map((id, i) => ({ id, distance: before.distances[i]! ** 2 / 2 })).filter((hit) => !skipped.has(hit.id));
          const after = ids.length > skipped.size ? await fresh.queryByVector(vector, TOLERANCE.top) : { ids: [] as string[], distances: [] as number[] };
          if (outside(asked, after.ids.map((id, i) => ({ id, distance: after.distances[i]! }))).length) failed.push(n + 1);
        }
      } finally { await old.close(); await fresh.close(); }
      collections.push({ collection: collection.name, questions: vectors.length, failed, notUnit });
      log(`${collection.name}: ${vectors.length - failed.length}/${vectors.length} questions within tolerance${failed.length ? ` (outside: ${failed.join(', ')})` : ''}; ${notUnit} stored vector(s) not of length 1`);
    }
  } finally { source.close(); }
  return { ok: collections.length > 0 && collections.every((report) => !report.failed.length && !report.notUnit), collections };
}
