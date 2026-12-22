/** `private-store status` (#3436): counts only. It changes nothing. */
import type { Context } from './context.ts';
import { printLastError, printState } from './fill.ts';
import { sayNotClean } from './move.ts';
import { openShared, sharedCollections } from './shared.ts';
import { idsOfSpace } from './shared-rows.ts';
import { listed, stateOf } from './store-state.ts';
import { VectorStoreUnavailable } from '@/vector/store-unavailable.ts';

export async function status(context: Context): Promise<number> {
  const { args, space, sqlite, log } = context;
  // A store that cannot be opened must not hide the rest: that is when the rest is needed.
  let unopened = false;
  try { printState(await stateOf(context), log); } catch (error) {
    if (!(error instanceof VectorStoreUnavailable)) throw error;
    unopened = true;
    const { waiting, failed } = listed(sqlite, space);
    log(`store: ${error.message}; on the list: ${waiting} (failed before: ${failed})`);
  }
  let own = 0, unsure = 0, crossed = 0;
  for (const at of sharedCollections(log)) {
    const { store } = await openShared(at);
    try {
      const found = await idsOfSpace(store, sqlite, space, args.maxRows);
      own += found.ids.length;
      unsure += found.unsure;
      crossed += found.crossed;
    } finally { await store.close().catch(() => {}); }
  }
  log(`rows of this space in the shared store: ${own}`);
  const clean = sayNotClean(space, unsure, crossed, log);
  printLastError(space, log);
  return clean && !unopened ? 0 : 1;
}
