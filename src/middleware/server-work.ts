/**
 * Work this server starts by itself has no request's space (#3436). A timer, a loop or a watcher keeps the async context it was
 * started in. When a request switches a plugin on with a space selected, the plugin's init runs inside that request, so its
 * worker went on in that space until the next restart. `inNoSpace` is put around such a start: a plugin's init and destroy,
 * its server process, its health function, core's own jobs. A listener is not such work: it runs
 * in the space of the event it is told about (src/plugins/sdk/events.ts).
 */
import { withoutCaller } from '../mcp/caller.ts';
import { withoutDbRequestContext } from './db-context.ts';
import { withTokenMark } from './private-token-mark.ts';
import { allSpacesActive, currentTenantId, runWithTenant } from './tenant.ts';

/**
 * Run it, and what it starts, without four things of the request: its space, the proof that it showed a private space's token, its request
 * id, and the name of its MCP caller (a note written later is not that person's).
 * Marks that only FORBID stay, so nothing is gained by being started: the read-only mark of an MCP call (src/mcp/write-access.ts), and
 * "may not create this space" (space-create-context.ts), which names one space.
 */
export function inNoSpace<T>(run: () => T): T {
  return runWithTenant(undefined, () => withTokenMark(undefined, new Headers(), () => withoutDbRequestContext(() => withoutCaller(run))));
}

/** One word for the space work runs in now: '' for none, '*' for a read of all spaces. To compare, not to show. */
export const workSpace = (): string => (allSpacesActive() ? '*' : currentTenantId() ?? '');
