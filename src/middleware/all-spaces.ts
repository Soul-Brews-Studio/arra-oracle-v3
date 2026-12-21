/**
 * "Everything" in Studio reads every space (#3299): a request with `X-Oracle-Tenant: *` is answered across every tenant
 * this arra holds, on the read routes that know how (GET /api/search, GET /api/list). This file is the gate.
 *
 * - Only GET/HEAD on those two routes: a write is never all-spaces (400), and any other route refuses the marker (400)
 *   rather than quietly reading one tenant under a label that says "every space".
 * - A token pinned to one space never widens to all of them (403): a member token (src/connect), a paired oracle's token
 *   (src/mcp/peer-tokens.ts) or a per-tenant API key (ORACLE_TENANT_API_KEYS).
 * - Otherwise the read is allowed only where the caller could already read each of those tenants one by one: no
 *   ORACLE_TENANT_TOKENS set (an open server: any tenant is readable by header), or the master token as Bearer, or an
 *   X-Oracle-Tenant-Token that every tenant would accept (the `*` entry). When some tenant would refuse it the whole
 *   read is refused with 403: tenants are never dropped from the answer in silence.
 */
import { timingSafeEqual } from 'node:crypto';
import { sqlite } from '../db/index.ts';
import { isLiveMemberToken } from '../connect/store.ts';
import { configuredMcpHttpToken } from '../mcp/http-auth.ts';
import { peerForToken } from '../mcp/peer-tokens.ts';
import {
  DEFAULT_TENANT_ID, LEGACY_TENANT_HEADER, ORG_HEADER, TENANT_API_KEY_HEADER, parseTenantApiKeys, parseTenantTokens, validateTenantToken,
} from './tenant.ts';

type Env = Record<string, string | undefined>;
/** The routes that answer across tenants (paths as routed: /api/v1 is rewritten to /api before this layer). */
const ALL_SPACES_ROUTES = new Set(['/api/search', '/api/list']);

const refuse = (status: 400 | 403, error: string) => Response.json({ success: false, error }, { status });

function bearer(headers: Headers): string {
  return headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? '';
}

function same(a: string, b: string): boolean {
  const left = Buffer.from(a), right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** The server's master token (ORACLE_MCP_HTTP_TOKEN, else ARRA_API_TOKEN) as Bearer: the same rule as Connect's admin. */
export function holdsMasterToken(headers: Headers, env: Env = process.env): boolean {
  const given = bearer(headers);
  const master = configuredMcpHttpToken(env);
  return Boolean(given && master && same(given, master));
}

/** A credential that belongs to one space: a member token, a paired oracle's token, or a per-tenant API key. */
export function pinnedCredential(headers: Headers): string | null {
  const keys = parseTenantApiKeys();
  const apiKey = headers.get(TENANT_API_KEY_HEADER)?.trim() ?? '';
  const token = bearer(headers);
  for (const [tenant, expected] of Object.entries(keys)) {
    if (tenant === '*' || !expected) continue;
    if ((apiKey && same(apiKey, expected)) || (token && same(token, expected))) return 'a tenant API key';
  }
  if (!token) return null;
  if (peerForToken(token)) return "a paired oracle's token";
  if (isLiveMemberToken(token)) return 'a member token';
  return null;
}

/** Every tenant this database holds: the tenants table plus each tenant_id on a document (one index seek per tenant). */
export function everyTenantId(): string[] {
  const ids = new Set<string>([DEFAULT_TENANT_ID]);
  try { for (const row of sqlite.prepare('SELECT id FROM tenants').all() as Array<{ id: string }>) ids.add(row.id); } catch { /* no table yet */ }
  const next = sqlite.prepare('SELECT MIN(tenant_id) AS id FROM oracle_documents WHERE tenant_id > ?');
  for (let after = ''; ;) {
    const row = next.get(after) as { id: string | null } | null;
    if (!row?.id) break;
    ids.add(row.id);
    after = row.id;
  }
  return [...ids].sort();
}

/** null = let the all-spaces read through; else the refusal to send. */
export function allSpacesRefusal(request: Request, env: Env = process.env): Response | null {
  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    return refuse(400, 'Writes are never all-spaces: X-Oracle-Tenant: * is for reads. Pick one space to write.');
  }
  const pathname = new URL(request.url).pathname.replace(/\/+$/, '');
  if (!ALL_SPACES_ROUTES.has(pathname)) {
    return refuse(400, 'X-Oracle-Tenant: * (all spaces) is answered by GET /api/search and GET /api/list only. Pick one space for this route.');
  }
  if (request.headers.get(LEGACY_TENANT_HEADER)?.trim() || request.headers.get(ORG_HEADER)?.trim()) {
    return refuse(400, 'conflicting tenant headers: X-Oracle-Tenant: * names every space');
  }
  const pinned = pinnedCredential(request.headers);
  if (pinned) return refuse(403, `All spaces refused: ${pinned} is pinned to one space and never reads the others.`);
  if (holdsMasterToken(request.headers, env)) return null;
  const tokens = parseTenantTokens(env.ORACLE_TENANT_TOKENS ?? '');
  if (Object.keys(tokens).length === 0) return null;
  const closed = everyTenantId().filter((tenant) => {
    try { validateTenantToken(request.headers, tenant, tokens); return false; } catch { return true; }
  });
  if (closed.length === 0) return null;
  return refuse(403, `All spaces refused: ${closed.length} space(s) on this server need a tenant token you did not send. `
    + 'Send the master token, or pick one space.');
}
