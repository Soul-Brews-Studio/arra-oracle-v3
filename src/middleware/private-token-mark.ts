/**
 * Proof that this call showed a private space's own token (#3436).
 *
 * The space id in the tenant context is not that proof: runWithTenant is also used by background work, the CLI and
 * plugins, and none of them checks a token. So the mark is set here only, by checking the token itself, and a private
 * vector store opens only under it. It names one space and counts only while that space is the current one.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { isPrivateSpace, privateSpaces } from './private-spaces.ts';
import { canonicalSpaceId } from './space-id.ts';
import { currentTenantId, parseTenantTokens, runWithTenant, safeEqual, TENANT_TOKEN_HEADER, validateTenantToken } from './tenant.ts';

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

/**
 * The token of a private space without its name: the header was empty, or a client's variable was not set. The call would run
 * in the default space, so what it writes would be there for everybody.
 */
export function refuseTokenWithoutSpace(headers: Headers, tenantId: string | undefined): void {
  const given = tenantId === undefined ? headers.get(TENANT_TOKEN_HEADER)?.trim() : '';
  if (!given || privateSpaces().size === 0) return;
  const tokens = parseTenantTokens(), shared = tokens.default ?? tokens['*'];
  if (shared && safeEqual(given, shared)) return; // it opens the default space too
  const own = canonicalSpaceId(process.env.ORACLE_TENANT_ID?.trim() ?? '');
  for (const space of privateSpaces()) {
    if (space !== own && tokens[space] && safeEqual(given, tokens[space])) throw new Error('this token is a private space\'s own, and the request names no space: send X-Oracle-Tenant');
  }
}

/**
 * The same for a request. Not on /mcp, where the call's argument may name the space; and not for a page: Studio sends the one token it keeps
 * with every request, also for the list of spaces and where the default space is picked, and it shows which space that is.
 */
export function refuseRequestWithoutSpace({ url, headers }: Request, tenantId: string | undefined): void {
  const page = ['origin', 'sec-fetch-site', 'x-requested-with'].some((name) => headers.has(name));
  if (!page && !/^\/mcp(\/|$)/.test(new URL(url).pathname)) refuseTokenWithoutSpace(headers, tenantId);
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
