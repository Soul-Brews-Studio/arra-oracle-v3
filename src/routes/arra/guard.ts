/**
 * Who may call what.
 *
 *   /api/arra/*        the box owner only: loopback callers (the CLI, the MCP server, skills
 *                      on this machine). A tailnet peer gets 403 — it is not its arra.
 *   /api/federation/*  the hub door is the plugin `hub` (Soul-Brews-Studio/arra-hub): it checks the private address
 *                      (tailnet/LAN) and a live node token itself; core only stamps the peer address (net.ts).
 *
 * A request with no stamped peer address never came through the real socket (an in-process
 * test calling `app.handle`); it is treated as local.
 */

import { isLoopback, peerIp } from '@/arra/net.ts';
import { isLoopbackBase } from '@/arra/loopback-base.ts';
import { crossOriginRefusal } from '@/connect/cross-site.ts';
import { isAdminRequest } from '@/connect/identity.ts';
import { holdsMasterToken } from '@/middleware/all-spaces.ts';
import { configuredMcpHttpToken } from '@/mcp/http-auth.ts';
import { ownerWriteDenied } from '@/server/owner-write.ts';
import { noCredentialsConfigured, RELAY_HEADERS, type StoreAdminDenial } from '@/server/store-admin.ts';

/** `tailscale serve` and Funnel connect from loopback and add tailscale-user-* and forwarding headers: the caller is not on this machine (#3388). */
export function isRelayed(request: Request): boolean {
  const names = [...request.headers.keys()].map((name) => name.toLowerCase());
  return names.some((name) => name.startsWith('tailscale-') || RELAY_HEADERS.includes(name) || name === 'cf-connecting-ip');
}

/**
 * Owner = a loopback caller that no proxy relayed. A request that came through `tailscale serve` (it carries tailscale-user-* or
 * forwarding headers) is a tailnet user wearing a loopback address, so it is the owner only as an admin (master Bearer or a login in
 * ARRA_ADMIN_LOGINS, counted only when no other site's page asks), and a write must not be cross-site. A browser on this machine also sends an Origin; it must be a
 * loopback page too (the hub UI at http://127.0.0.1:<port>/hub), so a website open in the
 * owner's browser can never make invites or revoke nodes through CORS. A write asks for more: writeRefusal below.
 */
export function isOwnerRequest(request: Request): boolean {
  const ip = peerIp(request);
  if (!(ip === null || isLoopback(ip))) return false;
  if (isRelayed(request)) {
    if (!(holdsMasterToken(request.headers) || isAdminRequest(request))) return false; // a login from another site's page is none (identity.ts)
    return /^(GET|HEAD|OPTIONS)$/i.test(request.method) || !crossOriginRefusal(request);
  }
  // DNS rebinding: a page on a rebound name sends its own Host, with no Origin on a same-origin GET. No Host at all = an in-process call.
  // The master Bearer is no ambient credential, a page cannot send it: its holder is the owner on any Host (an /etc/hosts alias of this machine).
  const host = request.headers.get('host')?.trim();
  if (host && !isLoopbackBase(`http://${host}`) && !holdsMasterToken(request.headers)) return false;
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    const host = new URL(origin).hostname.replace(/^\[|\]$/g, '');
    return host === 'localhost' || isLoopback(host);
  }
  catch { return false; }
}

/** Requests this process made itself (src/tools/arra.ts), known by the object: nothing a client sends can put one in here. */
const ownRequests = new WeakSet<Request>();
/** Marks a request of an MCP tool call. Who may call the tool is decided before that (src/mcp/member-policy.ts, peer-policy.ts). */
export function asOwnProcess(request: Request): Request { ownRequests.add(request); return request; }

const HOW = ' The arra command line and an MCP client send ORACLE_MCP_HTTP_TOKEN (or ARRA_API_TOKEN, ARRA_API_KEY) of the environment they start in: set it there to the master token of this server.';
const NONE_SET = ' This server has no master token yet: set ORACLE_MCP_HTTP_TOKEN for it as well.';

/**
 * On a server with a credential a page asks for a write, or for a look around the tailnet, only when it is this server's own: another program's
 * page on this machine (http://localhost:3000) is let in by isOwnerRequest to read. A page that sends the master token is the owner's tool. Being the
 * own page gives no right; writeRefusal still asks.
 */
export function pageRefusal(request: Request): StoreAdminDenial | null {
  const refused = noCredentialsConfigured() || holdsMasterToken(request.headers) ? null : crossOriginRefusal(request);
  return refused ? { status: 403, error: refused } : null;
}

/**
 * Why a caller isOwnerRequest lets in may still not write, or null. Being on this machine is enough only where the server has no credential of
 * any kind; with one, a write takes the master token or an admin's login from Studio's own page (src/server/owner-write.ts).
 */
export function writeRefusal(request: Request): StoreAdminDenial | null {
  if (/^(GET|HEAD|OPTIONS)$/i.test(request.method)) return null;
  if (ownRequests.has(request) || noCredentialsConfigured()) return null;
  const refused = ownerWriteDenied(request);
  if (!refused) return null;
  const masterSet = !!configuredMcpHttpToken() || !!process.env.ARRA_API_KEY?.trim();
  return { status: refused.status, error: refused.error + HOW + (masterSet ? '' : NONE_SET) };
}

export function denied(set: { status?: unknown }, status: 401 | 403, error: string) {
  set.status = status;
  return { ok: false, error };
}

export function failed(set: { status?: unknown }, error: unknown, status = 400) {
  set.status = status;
  return { ok: false, error: error instanceof Error ? error.message : String(error) };
}
