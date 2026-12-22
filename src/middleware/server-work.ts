/**
 * Work this server starts by itself has no request's space (#3436). A timer, a loop or a watcher keeps the async context it was
 * started in. When a request switches a plugin on with a space selected, the plugin's init runs inside that request, so its
 * worker went on in that space until the next restart. `inNoSpace` is put around such a start: a plugin's init and destroy,
 * its server process, its health function, core's own jobs. A listener is not such work: it runs
 * in the space of the event it is told about (src/plugins/sdk/events.ts).
 */
import { allSpacesActive, currentTenantId, runWithTenant } from './tenant.ts';
import { withTokenMark } from './private-token-mark.ts';

/** Run it, and what it starts, with no request's space and no request's token: like the server's own start. */
export function inNoSpace<T>(run: () => T): T {
  return runWithTenant(undefined, () => withTokenMark(undefined, new Headers(), run));
}

/** One word for the space work runs in now: '' for none, '*' for a read of all spaces. To compare, not to show. */
export const workSpace = (): string => (allSpacesActive() ? '*' : currentTenantId() ?? '');
