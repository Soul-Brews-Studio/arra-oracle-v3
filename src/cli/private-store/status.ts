/** `private-store status` (#3436): counts only. It changes nothing. */
import type { Context } from './context.ts';
import { printLastError, printState } from './fill.ts';
import { openShared, sharedCollections } from './shared.ts';
import { idsOfSpace } from './shared-rows.ts';
import { stateOf } from './store-state.ts';

export async function status(context: Context): Promise<number> {
  const { args, space, sqlite, log } = context;
  printState(await stateOf(context), log);
  let own = 0;
  for (const at of sharedCollections()) {
    const { store } = await openShared(at);
    try { own += (await idsOfSpace(store, sqlite, space, args.maxRows)).ids.length; } finally { await store.close().catch(() => {}); }
  }
  log(`rows of this space in the shared store: ${own}`);
  printLastError(space, log);
  return 0;
}
