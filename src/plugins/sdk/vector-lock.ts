/**
 * One `host.vector` writer at a time, in this process, for every store that has no transaction of its own (#3388). The call
 * asks whose an id is and then writes; with no lock two calls could both ask before either wrote, and both pass on an id that
 * was free. ONE key for all such stores (`SHARED_STORE_LOCK`): two collections, two model keys or two spellings of one
 * endpoint can be the same store behind, and the process cannot tell, so they never get two locks.
 * A store with a guarded write (sqlite-vec: the check runs inside its IMMEDIATE transaction) does not take this lock at all.
 * The lock holds for ONE call (its check and its write), never for a run: a bulk indexer takes and releases it per batch.
 * Embedding happens before the lock where the adapter takes a ready vector (LanceDB; vector.ts); the proxy store embeds on
 * its own side, inside its request, so that time is spent in the lock (bounded by the request timeout).
 * Waiters run in the order they came and wait at most `waitMs`: then they fail with a clear error and write nothing. The
 * holder is never timed out: releasing the lock while its write may still land would let the next check read a stale answer.
 * Single process only: a second server process on the same store is not held back by this.
 */
export const SHARED_STORE_LOCK = 'shared';
export const STORE_LOCK_WAIT_MS = 120_000;
const tails = new Map<string, Promise<void>>();

export async function withStoreLock<T>(key: string, fn: () => Promise<T>, waitMs: number = STORE_LOCK_WAIT_MS): Promise<T> {
  const before = tails.get(key) ?? Promise.resolve();
  let release!: () => void;
  const mine = new Promise<void>((resolve) => { release = resolve; });
  const tail = before.then(() => mine); // whoever comes next waits for everyone ahead, a waiter that gave up included
  tails.set(key, tail);
  void tail.then(() => { if (tails.get(key) === tail) tails.delete(key); });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const gaveUp = new Promise<true>((resolve) => { timer = setTimeout(() => resolve(true), waitMs); });
  // awaited here, not chained with then(): the caller's tenant context is still the active one below
  const timedOut = await Promise.race([before.then(() => false as const), gaveUp]);
  clearTimeout(timer);
  if (timedOut) {
    release(); // this call's own slot only: the write ahead still holds the lock for those behind
    throw new Error(`host.vector: the vector store is busy with another write (waited ${Math.round(waitMs / 1000)}s); nothing was done, try again (#3388)`);
  }
  try { return await fn(); } finally { release(); }
}
