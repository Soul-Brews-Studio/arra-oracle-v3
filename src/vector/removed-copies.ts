/**
 * What a store answers, as if the old vectors of removed copies were not in it any more (src/indexer/vectors-to-remove.ts). The text
 * beside a vector is what a reader gets, whatever the note under its id says now, so it is asked here, where every store is made
 * (shared-vector-guard.ts): a route written later need not know. The rest of what the store has beside it (a file's name, tags, a project) is
 * replaced by what the row of the note says now, and a filter is asked of that as well. A question for the nearest goes on until it has as many
 * as were asked for, because a shorter answer says that the store has no more.
 */
import type { VectorStoreAdapter } from './adapter.ts';

type Rows = { ids: string[]; metadatas: unknown[]; documents?: string[] };
/** The methods that give rows with what is stored beside them, and which argument says how many. */
const ROWS = new Map<PropertyKey, number>([['query', 1], ['queryById', 1], ['queryByVector', 1], ['getAllEmbeddings', 0]]);
/** With a filter by type a store looks at three times as many, and sqlite-vec takes 4,096 at most. */
const WIDEST = 1000;

export const givesRows = (method: PropertyKey): boolean => ROWS.has(method);

/** Every list of an answer has one entry for each row. */
const only = <T extends Rows>(rows: T, keep: (at: number) => boolean): T =>
  Object.fromEntries(Object.entries(rows).map(([key, value]) => [key, Array.isArray(value) ? value.filter((_, at) => keep(at)) : value])) as T;

export async function withoutRemoved(store: VectorStoreAdapter, method: string, args: unknown[]): Promise<Rows> {
  const ask = (given: unknown[]) => (Reflect.get(store, method) as (...given: unknown[]) => Promise<Rows>).apply(store, given);
  const [{ sqlite }, { oldAmong, removedVectors }] = await Promise.all([import('@/db/index.ts'), import('@/indexer/vectors-to-remove.ts')]);
  const removed = removedVectors(sqlite), storedOf = store.getDocumentsByIds?.bind(store), where = Object.entries(args[2] ?? {});
  if (!removed) return ask(args);
  if (method === 'queryById' && (await oldAmong(removed, [String(args[0])], storedOf)).size) throw new Error(`No embedding found for document: ${args[0]}`); // as the store says it of an id it does not have
  const at = ROWS.get(method)!, want = args[at] as number | undefined;
  for (let k = want; ; k = Math.min(WIDEST, k * 4)) {
    const rows = await ask(k === want ? args : args.map((arg, i) => (i === at ? k : arg))), { ids, documents } = rows;
    const old = documents ? null : await oldAmong(removed, ids, storedOf), now = ids.map((id, i) => removed.beside(id, documents?.[i]));
    const kept = only({ ...rows, metadatas: rows.metadatas.map((then, i) => now[i] ?? then) },
      (i) => (old ? !old.has(ids[i]!) : !removed.isOld(ids[i]!, documents![i])) && (!now[i] || where.every(([key, value]) => now[i]![key] === value)));
    if (k === undefined || want === undefined) return kept;
    if (kept.ids.length >= want || ids.length < k || k >= WIDEST) return only(kept, (i) => i < want);
  }
}
