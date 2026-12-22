/**
 * One writer at a time per vector collection, in this process (#3388). `host.vector` asks whose an id is and then writes; with
 * no lock two calls could both ask before either wrote, and both pass on an id that was free. The lock holds for ONE call (its
 * check and its write), never for a run: a bulk indexer takes and releases it per batch, and a batch that brings its own
 * vectors spends no embedding time inside it. Waiters run in the order they came; a call that throws releases the lock.
 * Single process only: a second server process on the same store is not held back by this (sqlite-vec adds its own
 * IMMEDIATE transaction for that, sqlite-vec-guarded.ts; LanceDB and the proxy store have none).
 */
const tails = new Map<string, Promise<void>>();

export async function withStoreLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const before = tails.get(key) ?? Promise.resolve();
  let release!: () => void;
  const mine = new Promise<void>((resolve) => { release = resolve; });
  const tail = before.then(() => mine);
  tails.set(key, tail);
  await before; // awaited here, not chained with then(): the caller's tenant context is still the active one below
  try { return await fn(); } finally {
    release();
    if (tails.get(key) === tail) tails.delete(key);
  }
}
