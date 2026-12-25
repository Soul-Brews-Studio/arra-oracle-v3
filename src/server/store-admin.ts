/**
 * Who may administer the shared store (#3383): register embedders, change the vector config, start or stop an index run,
 * export every tenant's text. One decision, reused by the vector, indexer, MCP and tenant routes.
 *
 *   1. The master token as Bearer: ORACLE_MCP_HTTP_TOKEN, or ARRA_API_TOKEN only when that is unset (src/mcp/http-auth.ts), or ARRA_API_KEY.
 *      Allowed. Not ambient, so no cross-site check.
 *   2. A Tailscale login in ARRA_ADMIN_LOGINS: allowed, but not for a page of another site, reads included (identity.ts identityOf), and a
 *      write only from Studio's own page (login-writes.ts).
 *   3. A member, peer, tenant-API-key or tenant-token credential: 403. It belongs to one space, never to the store.
 *   4. No credential configured at all (open local mode): allowed for a loopback caller with no tailnet login and a loopback Host
 *      header (a DNS-rebound page sends its own host name, #3388). A tailnet login coming through `tailscale serve` is a 403 naming
 *      it, never a silent pass.
 *   5. Otherwise 401 (no identity, no bearer) or 403.
 */
import { crossOriginRefusal } from '@/connect/cross-site.ts';
import { adminLogins, bearerOf, isAdminRequest, tailscaleIdentity } from '@/connect/identity.ts';
import { isLoopback } from '@/arra/net.ts';
import { isLoopbackBase } from '@/arra/loopback-base.ts';
import { configuredMcpHttpToken } from '@/mcp/http-auth.ts';
import { unlistedOriginRefusal } from '@/middleware/cross-site-writes.ts';
import { loginWriteRefusal } from './login-writes.ts';
import { holdsMasterToken, pinnedCredential, sharedMasterValue } from '@/middleware/all-spaces.ts';
import { isOneSpacesCredential } from '@/middleware/space-credential.ts';
import { privateSpaces } from '@/middleware/private-spaces.ts';
import { TENANT_TOKEN_HEADER, parseTenantApiKeys, parseTenantTokens } from '@/middleware/tenant.ts';

type Env = Record<string, string | undefined>;
export type StoreAdminDenial = { status: 401 | 403; error: string };

/**
 * `listedOrigins`: in open local mode a page whose origin is on the CORS list (the hosted Studio, the Vite ports) may write too. The page must
 * run on this machine: openLocal below asks for a loopback peer, a loopback Host and no relay first, so an Origin header alone opens nothing.
 * With any credential configured it changes nothing. Used by the routes of WITH_LISTED_ORIGINS only.
 */
export interface StoreAdminOptions { listedOrigins?: boolean }
/** Menu, tiers and content types: the Studio of a listed origin edits them on an open local server. `{}` here closes that. */
export const WITH_LISTED_ORIGINS: StoreAdminOptions = { listedOrigins: true };

const SAFE_METHODS = /^(GET|HEAD|OPTIONS)$/;
/** A proxy on this machine connects from loopback and names the real caller in one of these; a direct local curl or Vite's dev proxy does not. */
const RELAY_HEADER = /^(x-forwarded-(for|host)|forwarded|x-real-ip|via|cf-.+|tailscale-.+)$/i;
export const isRelayed = (request: Request): boolean => [...request.headers.keys()].some((name) => RELAY_HEADER.test(name));
const deny = (status: 401 | 403, error: string): StoreAdminDenial => ({ status, error });

function configured(read: () => unknown): boolean {
  try { return Object.keys(read() as object).length > 0; } catch { return true; /* unreadable config: treat as set, fail closed */ }
}

/** True when this server holds no credential of any kind: nothing is there to tell an owner from anyone else. */
export function noCredentialsConfigured(env: Env = process.env): boolean {
  return !configuredMcpHttpToken(env)
    && !env.ARRA_API_KEY?.trim()
    && adminLogins(env).length === 0
    && !configured(() => parseTenantTokens(env.ORACLE_TENANT_TOKENS ?? ''))
    && !configured(() => parseTenantApiKeys(env.ORACLE_TENANT_API_KEYS ?? ''))
    && privateSpaces(env.ORACLE_PRIVATE_SPACES ?? '').size === 0;
}

/** Open local mode: nothing configured, and the caller is on this machine with no relay in between (tailscale serve, Funnel, Cloudflare, any proxy that says so). */
function openLocal(request: Request, env: Env): boolean {
  if (!noCredentialsConfigured(env)) return false;
  const h = request.headers;
  const peer = h.get('x-arra-peer-ip')?.trim(); // '' = the server does not know who is at the other end; no header at all = an in-process call
  if (peer !== undefined && !isLoopback(peer)) return false;
  const host = h.get('host')?.trim();
  if (host && !isLoopbackBase(`http://${host}`)) return false; // DNS rebinding: the page's own name, not localhost. No Host at all = in-process call.
  return !isRelayed(request);
}

/**
 * Null when this request may administer the store; else the status and message to answer with. `method` is the method to decide for:
 * the request's own, or 'POST' to ask on a read "would a write from this same caller pass?" (GET /api/connect/me, for Studio's buttons).
 */
export function storeAdminDenied(request: Request, env: Env = process.env, method: string = request.method, { listedOrigins = false }: StoreAdminOptions = {}): StoreAdminDenial | null {
  const headers = request.headers;
  const safe = SAFE_METHODS.test(method.toUpperCase());
  if (holdsMasterToken(headers, env)) return null;
  const shared = sharedMasterValue(headers, env);
  if (shared) return deny(403, shared);
  if (isAdminRequest(request, env)) {
    const refused = safe ? null : loginWriteRefusal(request, env);
    return refused ? deny(403, refused) : null;
  }
  const pinned = pinnedCredential(headers);
  if (pinned || headers.get(TENANT_TOKEN_HEADER)?.trim()) {
    return deny(403, `Admins only: ${pinned ?? 'a tenant token'} belongs to one space, not to the shared store. Send the master token.`);
  }
  if (openLocal(request, env)) {
    // No credential to tell the owner from a web page the owner has open: a write must not be cross-site.
    const cross = safe ? null : (listedOrigins ? unlistedOriginRefusal : crossOriginRefusal)(request);
    return cross ? deny(403, cross) : null;
  }
  const who = tailscaleIdentity(headers, env);
  if (!who && !bearerOf(headers)) return deny(401, 'Admins only. Send the master token as a Bearer, or sign in through Tailscale as an admin.');
  if (who) {
    const cross = crossOriginRefusal(request);
    if (cross) return deny(403, cross);
    const note = noCredentialsConfigured(env) ? ' (no admin is configured here: set ARRA_ADMIN_LOGINS or ORACLE_MCP_HTTP_TOKEN)' : '';
    return deny(403, `Admins only: ${who.login} is not listed in ARRA_ADMIN_LOGINS${note}.`);
  }
  if (isOneSpacesCredential(bearerOf(headers), env)) return deny(403, 'Admins only: a tenant token belongs to one space, not to the shared store. Send the master token.');
  const { ARRA_API_TOKEN } = env, other = !!ARRA_API_TOKEN?.trim() && holdsMasterToken(headers, { ARRA_API_TOKEN });
  return deny(403, `Admins only: ${other ? 'ARRA_API_TOKEN is not the master token of this server, ORACLE_MCP_HTTP_TOKEN is: send that one.' : 'this credential is not the master token.'}`);
}
