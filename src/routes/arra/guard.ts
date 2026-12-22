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
import { loginWriteRefusal, runsOrSends } from '@/server/login-writes.ts';
import { RELAY_HEADERS } from '@/server/store-admin.ts';

/** `tailscale serve` and Funnel connect from loopback and add tailscale-user-* and forwarding headers: the caller is not on this machine (#3388). */
export function isRelayed(request: Request): boolean {
  const names = [...request.headers.keys()].map((name) => name.toLowerCase());
  return names.some((name) => name.startsWith('tailscale-') || RELAY_HEADERS.includes(name) || name === 'cf-connecting-ip');
}

/** A read opens to a login as it is, but not one that asks other machines (GET /api/arra/discover is on the list of login-writes.ts). */
const plainRead = (request: Request): boolean => /^(GET|HEAD|OPTIONS)$/i.test(request.method) && !runsOrSends(request);

/** A write that came through the relay with an admin's login and no token: why it is refused, or null (src/server/login-writes.ts). */
export function relayedLoginRefusal(request: Request): string | null {
  if (plainRead(request) || !isRelayed(request) || holdsMasterToken(request.headers) || !isAdminRequest(request)) return null;
  return loginWriteRefusal(request);
}

/**
 * Owner = a loopback caller that no proxy relayed. A request that came through `tailscale serve` (it carries tailscale-user-* or
 * forwarding headers) is a tailnet user wearing a loopback address, so it is the owner only as an admin (master Bearer or a login in
 * ARRA_ADMIN_LOGINS, counted only when no other site's page asks), and a write must not be cross-site and, with a login, comes from Studio's own page. A browser on this machine also sends an Origin; it must be a
 * loopback page too (the hub UI at http://127.0.0.1:<port>/hub), so a website open in the
 * owner's browser can never make invites or revoke nodes through CORS.
 */
export function isOwnerRequest(request: Request): boolean {
  const ip = peerIp(request);
  if (!(ip === null || isLoopback(ip))) return false;
  if (isRelayed(request)) {
    if (!(holdsMasterToken(request.headers) || isAdminRequest(request))) return false; // a login from another site's page is none (identity.ts)
    return plainRead(request) || !crossOriginRefusal(request) && !relayedLoginRefusal(request);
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

export function denied(set: { status?: unknown }, status: 401 | 403, error: string) {
  set.status = status;
  return { ok: false, error };
}

export function failed(set: { status?: unknown }, error: unknown, status = 400) {
  set.status = status;
  return { ok: false, error: error instanceof Error ? error.message : String(error) };
}
