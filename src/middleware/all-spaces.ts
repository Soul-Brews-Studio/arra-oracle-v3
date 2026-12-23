/**
 * "Everything" in Studio reads every space (#3299): a request with `X-Oracle-Tenant: *` is answered across every tenant
 * this arra holds, on the read routes that know how (GET /api/search, GET /api/list, GET /api/doc/<id>, GET /api/traces and /api/traces/<id>; GET /api/audit for the store admin only). This file is the gate, in two steps.
 *
 * 1. Fetch layer, `allSpacesRefusal`: the SHAPE of the request only, no credential and no database. Only GET/HEAD on
 *    search, list, doc/<id>, traces and traces/<id>: a write is never all-spaces (400), and any other route (traces/<id>/chain,
 *    /linked-chain, /distill, /link included) refuses the marker (400) rather than
 *    quietly reading one tenant under a label that says "every space". A request that passes is only MARKED all-spaces.
 * 2. Route layer, `allSpacesDenied`, called by those handlers: by then api-key-auth and api-token have run, so a
 *    caller who is not authenticated gets their 401 and learns nothing about the spaces here. A token pinned to one
 *    space never widens to all of them (403): a member token (src/connect), a paired oracle's token
 *    (src/mcp/peer-tokens.ts) or a per-tenant API key (ORACLE_TENANT_API_KEYS). Otherwise the read is allowed only where
 *    the caller could already read each tenant one by one: no ORACLE_TENANT_TOKENS set (an open server: any tenant is
 *    readable by header), or a master token as Bearer (ORACLE_MCP_HTTP_TOKEN, ARRA_API_TOKEN or ARRA_API_KEY), or an
 *    X-Oracle-Tenant-Token every tenant accepts (the `*` entry). When some tenant would refuse it the whole read is
 *    refused with 403: tenants are never dropped from the answer in silence. The 403 text names no count and no kind
 *    of token.
 */
import { timingSafeEqual } from 'node:crypto';
import { sqlite } from '../db/index.ts';
import { isLiveMemberToken } from '../connect/store.ts';
import { configuredMcpHttpToken } from '../mcp/http-auth.ts';
import { isPrivateSpace } from './private-spaces.ts';
import { SHARED_VALUE, isOneSpacesCredential } from './space-credential.ts';
import { peerForToken } from '../mcp/peer-tokens.ts';
import {
  DEFAULT_TENANT_ID, LEGACY_TENANT_HEADER, ORG_HEADER, TENANT_API_KEY_HEADER, parseTenantApiKeys, parseTenantTokens, validateTenantToken,
} from './tenant.ts';

type Env = Record<string, string | undefined>;
/** The routes that answer across tenants (paths as routed: /api/v1 is rewritten to /api before this layer). */
const ALL_SPACES_ROUTES = new Set(['/api/search', '/api/list', '/api/audit']);
/** GET /api/doc/<id>: one note by id, so a Feed card from any space opens (the id may hold %23 for '#', or a slash). */
const ALL_SPACES_DOC = /^\/api\/doc\/[^/]+/;
/** GET /api/traces and GET /api/traces/<id> (not /chain, /linked-chain): the Traces page under Everything (#3369). */
const ALL_SPACES_TRACES = /^\/api\/traces(\/[^/]+)?$/;
const answersAllSpaces = (pathname: string) => ALL_SPACES_ROUTES.has(pathname) || ALL_SPACES_DOC.test(pathname) || ALL_SPACES_TRACES.test(pathname);

const refuse = (status: 400 | 403, error: string) => Response.json({ success: false, error }, { status });

function bearer(headers: Headers): string {
  return headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? '';
}

function same(a: string, b: string): boolean {
  const left = Buffer.from(a), right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** A master token as Bearer: Connect's admin token (ORACLE_MCP_HTTP_TOKEN, else ARRA_API_TOKEN) or the REST key
 *  api-key-auth checks (ARRA_API_KEY): the server owner's own credentials. A value that is also one space's credential is that space's. */
export function holdsMasterToken(headers: Headers, env: Env = process.env): boolean {
  const given = bearer(headers);
  return isMasterValue(given, env) && !isOneSpacesCredential(given, env);
}

const isMasterValue = (given: string, env: Env): boolean => !!given && [configuredMcpHttpToken(env), env.ARRA_API_KEY?.trim() ?? ''] // ARRA_API_KEY: the key auth.ts configuredApiKey() reads
  .some((master) => !!master && same(given, master));

/** The Bearer is the master token's value, and a space, a member or a paired oracle has the same one. Said only to the sender of that very value. */
export function sharedMasterValue(headers: Headers, env: Env = process.env): string | null {
  const given = bearer(headers);
  return isMasterValue(given, env) && isOneSpacesCredential(given, env) ? SHARED_VALUE : null;
}

/** ORACLE_MCP_HTTP_TOKEN as Bearer. It opens /api beside an ARRA_API_TOKEN or ARRA_API_KEY of another value too: a request carries one Bearer. */
export function holdsMcpToken(headers: Headers): boolean {
  const { ORACLE_MCP_HTTP_TOKEN } = process.env;
  return !!ORACLE_MCP_HTTP_TOKEN?.trim() && holdsMasterToken(headers, { ORACLE_MCP_HTTP_TOKEN });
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

/** Every tenant this database holds: the tenants table plus each tenant_id on a document or a trace (one index seek per
 *  tenant). trace_log counts too: the all-spaces trace list answers its rows, so a trace-only space is token-checked (#3369). */
export function everyTenantId(): string[] {
  const ids = new Set<string>([DEFAULT_TENANT_ID]);
  try { for (const row of sqlite.prepare('SELECT id FROM tenants').all() as Array<{ id: string }>) ids.add(row.id); } catch { /* no table yet */ }
  for (const table of ['oracle_documents', 'trace_log']) {
    let next;
    try { next = sqlite.prepare(`SELECT MIN(tenant_id) AS id FROM ${table} WHERE tenant_id > ?`); } catch { continue; /* no table yet */ }
    for (let after = ''; ;) {
      const row = next.get(after) as { id: string | null } | null;
      if (!row?.id) break;
      ids.add(row.id);
      after = row.id;
    }
  }
  return [...ids].filter((id) => !isPrivateSpace(id)).sort(); // a private space is outside every all-spaces read, so it never asks for a token (#3374)
}

/** Fetch layer: null = mark the request all-spaces and let it on; else the 400 to send. Shape only (see the header). */
export function allSpacesRefusal(request: Request): Response | null {
  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    return refuse(400, 'Writes are never all-spaces: X-Oracle-Tenant: * is for reads. Pick one space to write.');
  }
  const pathname = new URL(request.url).pathname.replace(/\/+$/, '');
  if (!answersAllSpaces(pathname)) {
    return refuse(400, 'X-Oracle-Tenant: * (all spaces) is answered by GET /api/search, GET /api/list, GET /api/doc/<id>, GET /api/traces[/<id>] and GET /api/audit only. Pick one space for this route.');
  }
  if (request.headers.get(LEGACY_TENANT_HEADER)?.trim() || request.headers.get(ORG_HEADER)?.trim()) {
    return refuse(400, 'conflicting tenant headers: X-Oracle-Tenant: * names every space');
  }
  return null;
}

export const PINNED_REFUSAL = 'All spaces refused: this credential is pinned to one space and never reads the others. Pick one space.';
export const TOKEN_REFUSAL = 'All spaces refused: some spaces on this server need a tenant token this request did not carry. '
  + 'Send the master token, or pick one space.';

/** Route layer, after authentication: null = this caller may read every space; else the 403 message. */
export function allSpacesDenied(headers: Headers, env: Env = process.env): string | null {
  if (pinnedCredential(headers)) return PINNED_REFUSAL;
  if (holdsMasterToken(headers, env)) return null;
  const tokens = parseTenantTokens(env.ORACLE_TENANT_TOKENS ?? '');
  if (Object.keys(tokens).length === 0) return null;
  const closed = everyTenantId().some((tenant) => {
    try { validateTenantToken(headers, tenant, tokens); return false; } catch { return true; }
  });
  return closed ? TOKEN_REFUSAL : null;
}
