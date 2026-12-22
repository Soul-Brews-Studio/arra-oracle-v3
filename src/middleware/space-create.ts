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
 * Reads are not touched: GET/HEAD of an unknown space answer 200 and empty as before, and create no row.
 * An admin's write under a new id works as before (the trigger makes the row); POST /api/tenants is the usual way.
 * Callers pinned to a space on /mcp (a member token, a paired oracle's token) are decided per tool call, where their
 * space is known: src/mcp/space-create.ts.
 */
import { isLiveMemberToken } from '../connect/store.ts';
import { peerForToken } from '../mcp/peer-tokens.ts';
import { storeAdminDenied } from '../server/store-admin.ts';
import { applyCorsHeaders } from './cors.ts';
import { isNamedSpace, namedSpaces, type NamedSpaces } from './named-spaces.ts';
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

/** The store admin's answer; a config that cannot be read while asking is a no. */
function isAdmin(request: Request, env: Env): boolean {
  try { return storeAdminDenied(request, env) === null; } catch { return false; }
}

/**
 * Null = let the request on; else the 403. `space` is the space the request resolved to (the tenant context).
 * The answer carries the CORS headers of an allowed origin, so a hosted Studio can show the message.
 */
export function newSpaceRefusal(request: Request, space: string | undefined, env: Env = process.env, known: () => NamedSpaces = () => namedSpaces(env)): Response | null {
  if (SAFE_METHODS.test(request.method)) return null;
  if (!space || space === DEFAULT_TENANT_ID) return null;
  const reason = unknownSpaceReason(space, known());
  if (!reason) return null;
  if (isAdmin(request, env)) return null;
  if (pinnedOnMcp(request)) return null;
  const headers: Record<string, string> = {};
  if (middlewareEnabled('cors')) applyCorsHeaders(headers, request);
  return Response.json({ success: false, error: reason }, { status: 403, headers });
}

/** After tenant-fetch in the chain: the tenant context is the space the request resolved to. An all-spaces request is a read. */
export function createSpaceCreateFetch(next: FetchHandler): FetchHandler {
  return (request) => (allSpacesActive() ? null : newSpaceRefusal(request, currentTenantId())) ?? next(request);
}
