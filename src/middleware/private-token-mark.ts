/**
 * Proof that this call showed a private space's own token (#3436).
 *
 * The space id in the tenant context is not that proof: runWithTenant is also used by background work, the CLI and
 * plugins, and none of them checks a token. So the mark is set here only, by checking the token itself, and a private
 * vector store opens only under it. It names one space and counts only while that space is the current one.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { isPrivateSpace } from './private-spaces.ts';
import { canonicalSpaceId } from './space-id.ts';
import { currentTenantId, runWithTenant, TENANT_TOKEN_HEADER, validateTenantToken } from './tenant.ts';

const shown = new AsyncLocalStorage<string | undefined>();

/** Runs `callback`, marked when `tenantId` is a private space and `headers` carry its own token. Never throws by itself: refusing the call is the caller's job. */
export function withTokenMark<T>(tenantId: string | undefined, headers: Headers, callback: () => T): T {
  return shown.run(accepted(tenantId, headers), callback);
}

function accepted(tenantId: string | undefined, headers: Headers): string | undefined {
  if (!tenantId || !isPrivateSpace(tenantId)) return undefined;
  try { validateTenantToken(headers, tenantId); } catch { return undefined; }
  return canonicalSpaceId(tenantId);
}

export function privateTokenAccepted(spaceId: string): boolean {
  const id = canonicalSpaceId(spaceId);
  return isPrivateSpace(id) && shown.getStore() === id && currentTenantId() === id;
}

/** For a command with no request: checks `token` like the header, throws when it is wrong, then runs inside the space with the mark. */
export function runAsOpenedPrivateSpace<T>(spaceId: string, token: string, callback: () => T): T {
  if (!isPrivateSpace(spaceId)) throw new Error('not a private space');
  let headers: Headers;
  try { headers = new Headers({ [TENANT_TOKEN_HEADER]: token }); } catch { throw new Error('invalid tenant token'); } // the original error may repeat the token
  validateTenantToken(headers, spaceId);
  return runWithTenant(spaceId, () => withTokenMark(spaceId, headers, callback));
}
