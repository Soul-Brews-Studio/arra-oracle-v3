/**
 * Creating a space is an admin act (#3388). Migration 0032 inserts a `tenants` row the first time a document is written
 * under a tenant id that has none, so before this gate any caller could make a space "named" with one write, and the
 * default space then stops reading and indexing the projects that name owns.
 *
 * The rule, in the fetch layer right after tenant-fetch (the space is resolved there, and the admin answer needs only
 * the request's headers): a WRITE (any method but GET, HEAD, OPTIONS) whose space is not `default` and is not one this
 * server knows (src/middleware/named-spaces.ts: a token entry, an API-key entry, a `tenants` row, a private-list entry)
 * is answered 403, unless the caller is a store admin (src/server/store-admin.ts). When the list of spaces could not be
 * read in full (a config that does not parse, a table that cannot be read) every such write is refused for a non-admin.
 *
 * Let on, each inside the mark of src/middleware/space-create-context.ts (the plugin host stores nothing for it):
 *   - GET, HEAD, OPTIONS: reads answer 200 and empty as before, and create no row;
 *   - a POST that only reads, sign-in and sign-out, an invite being used (src/middleware/space-create-reads.ts);
 *   - a request the auth layer answers 401 anyway (ARRA_API_KEY, ARRA_API_TOKEN, the bearer check of /mcp): it gets that
 *     401 for every space id, so a caller with no credential does not learn which ids exist.
 * An admin's write under a new id works as before (the trigger makes the row); POST /api/tenants is the usual way.
 * Callers pinned to a space on /mcp (a member token, a paired oracle's token) are decided per tool call, where their
 * space is known: src/mcp/space-create.ts.
 */
import { isLiveMemberToken } from '../connect/store.ts';
import { peerForToken } from '../mcp/peer-tokens.ts';
import { isApiAuthorized, isApiPathProtected } from '../server/api-token-auth.ts';
import { storeAdminDenied } from '../server/store-admin.ts';
import { holdsMasterToken } from './all-spaces.ts';
import { apiKeyAuthFailure } from './auth.ts';
import { applyCorsHeaders } from './cors.ts';
import { isNamedSpace, namedSpaces, type NamedSpaces } from './named-spaces.ts';
import { withNewSpaceRefused } from './space-create-context.ts';
import { postOnlyReads } from './space-create-reads.ts';
import { refusedWrite } from './space-create-refused.ts';
import { middlewareEnabled } from './switches.ts';
import { DEFAULT_TENANT_ID, allSpacesActive, currentTenantId } from './tenant.ts';

type Env = Record<string, string | undefined>;
type FetchHandler = (request: Request) => Response | Promise<Response>;

const SAFE_METHODS = /^(GET|HEAD|OPTIONS)$/i;

export const unknownSpaceMessage = (space: string): string =>
  `space "${space}" does not exist on this server; an admin creates it (POST /api/tenants with the master token, or an admin login)`;
export const SPACES_UNREADABLE = 'the spaces of this server could not be read (check ORACLE_TENANT_TOKENS, ORACLE_TENANT_API_KEYS and the database); '
  + 'until then only an admin writes under a named space';

/** Why a non-admin may not write under this space, or null: the default space, or a space this server knows. */
export function unknownSpaceReason(space: string | undefined, known: NamedSpaces = namedSpaces()): string | null {
  if (!space || space === DEFAULT_TENANT_ID) return null;
  if (!known.complete) return SPACES_UNREADABLE;
  return isNamedSpace(space, known) ? null : unknownSpaceMessage(space);
}

/** /mcp with a member token or a paired oracle's token: the header names nothing for them (src/mcp/tenant.ts picks their space). */
function pinnedOnMcp(request: Request): boolean {
  if (new URL(request.url).pathname.replace(/\/+$/, '') !== '/mcp') return false;
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? '';
  return !!token && (!!peerForToken(token) || isLiveMemberToken(token));
}

/**
 * The store admin's answer for a WRITE from this caller, whatever the request's own method: a GET that a page on another
 * site sends with an admin's login is not the admin (a plugin route may store on GET). A config that cannot be read is a no.
 */
function isAdmin(request: Request, env: Env): boolean {
  try { return storeAdminDenied(request, env, 'POST') === null; } catch { return false; }
}

/**
 * Why this request may not create its space, or null: the default space, a space this server knows, an admin, a caller
 * pinned on /mcp. Asked for every method. `space` is the space the request resolved to (the tenant context).
 */
export function newSpaceReason(request: Request, space: string | undefined, env: Env = process.env, known: () => NamedSpaces = () => namedSpaces(env)): string | null {
  if (!space || space === DEFAULT_TENANT_ID) return null;
  const reason = unknownSpaceReason(space, known());
  if (!reason || isAdmin(request, env) || pinnedOnMcp(request)) return null;
  return reason;
}

/**
 * True when the auth layer answers this request 401 whatever space it names, before any handler runs: api-key-auth and
 * api-token are global hooks that cannot be switched off (the plugin mount runs the same two checks, src/plugins/route-guard.ts),
 * and /mcp checks its bearer first (src/routes/mcp/streamable.ts; whoever reaches here is no admin and holds no member or
 * peer token, so only the master token is left to check). Any doubt is false: the gate answers.
 */
export function authAnswersFirst(request: Request, env: Env = process.env): boolean {
  try {
    const pathname = new URL(request.url).pathname;
    if (apiKeyAuthFailure(request)) return true;
    if (isApiPathProtected(pathname) && !isApiAuthorized(request)) return true;
    return pathname.replace(/\/+$/, '') === '/mcp' && !holdsMasterToken(request.headers, env);
  } catch { return false; }
}

/** The 403. It carries the CORS headers of an allowed origin, so a hosted Studio can show the message. */
function forbidden(request: Request, reason: string): Response {
  const headers: Record<string, string> = {};
  if (middlewareEnabled('cors')) applyCorsHeaders(headers, request);
  return Response.json({ success: false, error: reason }, { status: 403, headers });
}

/** Null = let the request on; else the 403. The POSTs that only read are decided by the caller (they need the body). */
export function newSpaceRefusal(request: Request, space: string | undefined, env: Env = process.env, known: () => NamedSpaces = () => namedSpaces(env)): Response | null {
  if (SAFE_METHODS.test(request.method)) return null;
  const reason = newSpaceReason(request, space, env, known);
  return reason && !authAnswersFirst(request, env) ? forbidden(request, reason) : null;
}

/** After tenant-fetch in the chain: the tenant context is the space the request resolved to. An all-spaces request is a read. */
export function createSpaceCreateFetch(next: FetchHandler): FetchHandler {
  return (request) => {
    if (allSpacesActive()) return next(request);
    const space = currentTenantId();
    const reason = newSpaceReason(request, space);
    if (!reason) return next(request);
    const marked = () => withNewSpaceRefused(space!, reason, () => next(request));
    if (SAFE_METHODS.test(request.method) || authAnswersFirst(request)) return marked();
    // A refusal is logged and counted per caller (space-create-refused.ts): probing is visible and bounded.
    return postOnlyReads(request).then((reads) => (reads ? marked() : refusedWrite(request, space!, reason, () => forbidden(request, reason))));
  };
}
