/**
 * One meaning search per request (#3466). A search reads its answer at two depths: page 1's own pool, and the widest one
 * that the later pages come from. A store returns its hits nearest first, so the hits for a smaller `k` are the front of
 * the hits for a larger one. Inside `shareNearest` the store is asked once, for the widest, and the smaller read is cut
 * from that answer: the question is embedded once. Outside it every call goes to the store as it is.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

type Hits = { ids: string[]; distances?: unknown[]; documents?: unknown[]; metadatas?: unknown[] };
type Asked = { key: string; k: number; hits: Promise<Hits> };
const shared = new AsyncLocalStorage<{ widest: number; asked: WeakMap<object, Asked[]> }>();

export const shareNearest = <T>(widest: number, run: () => T): T => shared.run({ widest, asked: new WeakMap() }, run);

/**
 * @param client the store (each collection has its own)
 * @param key    what is asked: the question and the store-side filter
 * @param factor how many hits per wanted note the caller asks for (src/search/vector-filter.ts)
 */
export async function nearest<R extends Hits>(client: object, key: string, k: number, factor: number, ask: (k: number) => Promise<R>): Promise<R> {
  const share = shared.getStore();
  if (!share) return ask(k);
  const asked = share.asked.get(client) ?? [];
  share.asked.set(client, asked);
  let found = asked.find((one) => one.key === key && one.k >= k);
  if (!found) {
    const widest = Math.max(k, share.widest * factor);
    found = { key, k: widest, hits: ask(widest) }; // a failure is shared too: both reads then fall back to keywords
    asked.push(found);
  }
  const hits = await found.hits as R;
  return {
    ...hits, ids: (hits.ids ?? []).slice(0, k), distances: hits.distances?.slice(0, k),
    documents: hits.documents?.slice(0, k), metadatas: hits.metadatas?.slice(0, k),
  };
}
