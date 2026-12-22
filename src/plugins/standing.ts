/**
 * For whom is this running? A host outlives the call it was made for: a plugin keeps the one from its init, and a listener it registered
 * there runs inside whatever request emits. So the standing of the first caller travels with the work itself, through everything it awaits
 * and every timer it starts, and host.plugins.call asks it beside the host's own (unified-loader.ts).
 *
 * Set for every HTTP request (middleware/chain.ts, and the plugin mount) and every MCP tool call, stdio too (mcp/caller.ts). What this server
 * starts itself is the owner's and says so (`asOwner`): a plugin's init and destroy with the timers they start (unified-loader.ts), also
 * when a request switched the plugin on, and core's own jobs (server.ts). Work that carries no standing is NOT the owner's: Bun loses it in the
 * body of `new Response(asyncGenerator())`, in an AbortSignal.timeout listener and in the onmessage of a MessagePort or BroadcastChannel, whoever's request made them,
 * the owner's own work from init included: use setTimeout there.
 * Read host.tenant before a streamed answer starts.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

/** May the caller do what is closed? `onlyReads`: a closed route that only reads (LOGIN_READS), which an admin login may. */
export type May = (onlyReads: boolean) => boolean;
const asked = new AsyncLocalStorage<May>();

/** Run it for this caller. Inside somebody else's call it can only be less than theirs. */
export function askedBy<T>(may: May, run: () => T): T {
  const outer = asked.getStore();
  return asked.run(outer ? (onlyReads) => outer(onlyReads) && may(onlyReads) : may, run);
}
/** Work this server starts itself, whoever's call it happens in. */
export const asOwner = <T>(run: () => T): T => asked.run(() => true, run);
export const callerMay: May = (onlyReads) => asked.getStore()?.(onlyReads) ?? false;
