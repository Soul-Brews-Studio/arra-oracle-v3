/**
 * "This request may not create its space" (#3388), carried with the request so the layers that store can ask.
 *
 * The fetch gate (src/middleware/space-create.ts) refuses a WRITE by its method. A request it lets on while the caller is
 * not an admin and the space is not one this server knows (a GET or HEAD, a POST that only reads, a request the auth
 * layer answers) runs inside this mark, and so does a member's tool call on /mcp when the member's space does not exist
 * (src/mcp/space-create.ts). The plugin host reads it before it stores (`host.documents.put`, `learn`, `index`,
 * `host.traces.put`), so a plugin route that stores on GET, or a plugin tool marked read-only that stores, cannot make
 * the space either.
 *
 * No mark = no refusal: the operator's own processes (CLI, stdio MCP, the indexer, a background job) have no request.
 * The mark names its space: work the server moves to another space (the shared store, the default space) is not refused.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { canonicalSpaceId } from './space-id.ts';
import { activeTenantId } from './tenant.ts';

type Mark = { space: string; reason: string };
const marks = new AsyncLocalStorage<Mark>();

/** Run `run` as a request that may not create `space`; `reason` is what a refused store says. */
export function withNewSpaceRefused<T>(space: string, reason: string, run: () => T): T {
  return marks.run({ space: canonicalSpaceId(space), reason }, run);
}

/** Why a store under `space` (the active space) is refused for this request, or null. */
export function newSpaceWriteReason(space: string = activeTenantId()): string | null {
  const mark = marks.getStore();
  return mark && mark.space === canonicalSpaceId(space) ? mark.reason : null;
}

/** Throws when this request may not create the active space. `call` names the store for the message. */
export function assertSpaceTakesWrite(call: string): void {
  const reason = newSpaceWriteReason();
  if (reason) throw new Error(`${call} is refused: ${reason}`);
}
