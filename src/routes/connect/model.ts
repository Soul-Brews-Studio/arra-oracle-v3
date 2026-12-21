// Shared by the /api/connect routes: who is asking, which company space, and whether they are an admin.
import { t } from 'elysia';
import { DEFAULT_TENANT_ID, tenantIdFor } from '@/middleware/tenant.ts';
import { bearerOf, identityOf, isAdminRequest, type Identity } from '@/connect/identity.ts';
import type { MemberRow } from '@/connect/store.ts';

export interface ConnectOptions { env?: Record<string, string | undefined> }
export type ConnectContext = { ok: true; identity: Identity | null; admin: boolean; tenant: string; env: Record<string, string | undefined> } | { ok: false; status: number; error: string };
type Set = { status?: number | string };

export const ScopeBody = t.Object({ scope: t.Union([t.Literal('read'), t.Literal('write')]) });

/**
 * Identity here is ambient (tailscale serve adds the headers for whoever the browser is), so a web page the person opens must not be able
 * to act as them. A POST is refused when the browser says it is cross-site (Sec-Fetch-Site), or, with no such header, when its Origin is not
 * this host, or when the body is not JSON (a form or text/plain post is "simple": it is sent with no CORS preflight). Null when it is fine.
 */
export function crossSiteRefusal(request: Request): string | null {
  const site = request.headers.get('sec-fetch-site');
  const origin = request.headers.get('origin');
  if (site) {
    if (site !== 'same-origin' && site !== 'none') return `Refused: this request came from another site (${site}).`;
  } else if (origin) {
    const host = request.headers.get('host') ?? new URL(request.url).host;
    const allowed = [host, request.headers.get('x-forwarded-host')].filter(Boolean);
    let from = '';
    try { from = new URL(origin).host; } catch { /* Origin: null (a sandboxed frame) */ }
    if (!from || !allowed.includes(from)) return 'Refused: this request came from another origin.';
  }
  const type = (request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') return 'Refused: send the request as application/json.';
  return null;
}

/** The company space is X-Oracle-Tenant (default "default"); a bad tenant header or a missing tenant token is a 400. A cross-site POST is a 403. */
export function contextOf(request: Request, options: ConnectOptions): ConnectContext {
  const env = options.env ?? process.env;
  if (request.method === 'POST') {
    const refusal = crossSiteRefusal(request);
    if (refusal) return { ok: false, status: 403, error: refusal };
  }
  try {
    return { ok: true, identity: identityOf(request, env), admin: isAdminRequest(request, env), tenant: tenantIdFor(request) ?? DEFAULT_TENANT_ID, env };
  } catch (error) {
    return { ok: false, status: 400, error: error instanceof Error ? error.message : String(error) };
  }
}

export function fail(set: Set, status: number, error: string) {
  set.status = status;
  return { error };
}

/** An error body when the caller may not do an admin thing (401 with no credentials at all, else 403), or null. */
export function adminRefusal(ctx: Extract<ConnectContext, { ok: true }>, request: Request, set: Set) {
  if (ctx.admin) return null;
  if (!ctx.identity && !bearerOf(request.headers)) return fail(set, 401, 'Sign in through Tailscale or send the admin token.');
  return fail(set, 403, 'Admins only. Ask an admin (ARRA_ADMIN_LOGINS) for this.');
}

/** What the page may see of a token: ids and dates, never a secret or its hash. */
export const publicToken = (row: MemberRow) => ({ id: row.id, created_at: row.created_at, last_used_at: row.last_used_at, scope: row.scope, revoked: row.revoked });
export const publicMember = (row: MemberRow) => ({ ...publicToken(row), login: row.login, name: row.name, created_by: row.created_by });
