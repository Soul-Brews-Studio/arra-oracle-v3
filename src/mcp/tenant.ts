import { DEFAULT_TENANT_ID, TENANT_HEADER, TENANT_TOKEN_HEADER, parseTenantTokens, runWithTenant, tenantIdFromHeaders, validateTenantToken } from '../middleware/tenant.ts';
import { isPrivateSpace, privateSpaces, PRIVATE_SPACE_REFUSAL } from '../middleware/private-spaces.ts';
import { canonicalSpaceId } from '../middleware/space-id.ts';
import { refuseTokenWithoutSpace, withTokenMark } from '../middleware/private-token-mark.ts';
import { memberTenant } from './member-policy.ts';
import { peerOf } from './peer-policy.ts';

type McpHeaders = Record<string, string | string[] | undefined>;
type Extra = { authInfo?: { clientId?: string; extra?: Record<string, unknown> }; requestInfo?: { headers?: McpHeaders } } | undefined;

const MCP_TENANT_ARG_KEYS = ['tenantId', 'tenant_id', 'tenant', 'orgId', 'org_id'] as const;

/** X-Oracle-Tenant from an MCP request's HTTP headers (SDK requestInfo), if any. */
export function headerTenant(headers: McpHeaders | undefined): string | undefined {
  const raw = headers?.[TENANT_HEADER.toLowerCase()] ?? headers?.[TENANT_HEADER];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value?.trim() || undefined;
}

function explicitTenantArg(args: Record<string, unknown>): string | undefined {
  const given = MCP_TENANT_ARG_KEYS.filter((key) => args[key] !== undefined).map((key) => args[key]);
  const named = given.filter((value): value is string => typeof value === 'string' && value.trim().length > 0).map((value) => value.trim());
  // With a private space a slip in the name may not end in the shared one: the note would be there for everybody.
  if (privateSpaces().size > 0) {
    if (named.length < given.length) throw new Error('the space argument (tenantId) must be the id of a space as text; leave it out for the default space');
    if (new Set(named.map(canonicalSpaceId)).size > 1) throw new Error('two space arguments name two spaces: send one');
  }
  return named[0];
}

/**
 * The tenant an MCP tool call runs in (#3316). A member token is pinned to its space and a paired oracle's token to
 * this server's own space (pairing names no tenant), whatever the argument or header asks. Anyone else (the master
 * token, an open server, stdio) may name a tenant by argument, but the argument passes the same ORACLE_TENANT_TOKENS
 * check as X-Oracle-Tenant (the header itself was checked by the tenant fetch layer), so it never reaches a
 * token-protected tenant the header could not.
 */
export function mcpCallTenant(extra: Extra, args: Record<string, unknown>): string | undefined {
  const member = memberTenant(extra);
  if (member) {
    // #3388: a credential is never carried over to the canonical space. A token an earlier build minted under another case of
    // the id was minted without that space's own token rule, so it is refused; the member connects again.
    if (member !== canonicalSpaceId(member)) throw new Error('this member token was issued under an old spelling of its space id: connect again');
    if (isPrivateSpace(member)) throw new Error(PRIVATE_SPACE_REFUSAL(member)); // a member token never opens a private space (#3374)
    return member;
  }
  const raw = extra?.requestInfo?.headers;
  const headers = toHeaders(raw);
  // The request's tenant the way the fetch layer reads it: X-Oracle-Tenant, X-Tenant-ID, X-Org-Id or a tenant API key.
  // Throws on a malformed, conflicting or "*" tenant, for a peer too.
  const tenant = tenantIdFromMcpArgs(args, raw ? tenantIdFromHeaders(headers) : undefined);
  if (peerOf(extra)) {
    // Refused here, before any proxying: an upstream server cannot tell a peer from the owner whose space token is sent along.
    const own = tenantIdFromMcpArgs({}) ?? DEFAULT_TENANT_ID;
    if (isPrivateSpace(own)) throw new Error('this server runs in a private space, which a paired oracle cannot enter');
    return own;
  }
  // Fail closed over HTTP: the tenant the call ends up in shows its token where one is set, whichever header, argument or
  // ORACLE_TENANT_ID fallback brought it there. Stdio has no request headers: its caller holds the config, and only an
  // argument naming a protected tenant is refused there.
  if (raw) { refuseTokenWithoutSpace(headers, tenant); validateTenantToken(headers, tenant ?? DEFAULT_TENANT_ID); }
  else if (isPrivateSpace(tenant)) {
    // Stdio: a private space opens only for a process that was handed its token explicitly (ORACLE_TENANT_TOKEN), not by a config that merely holds the token map.
    const given = process.env.ORACLE_TENANT_TOKEN?.trim();
    if (!given) throw new Error(`private space "${tenant}" needs ORACLE_TENANT_TOKEN set explicitly for this process`);
    validateTenantToken(new Headers({ [TENANT_TOKEN_HEADER]: given }), tenant);
  } else if (explicitTenantArg(args)) validateTenantToken(headers, tenant);
  return tenant;
}

/** Runs a call in the space mcpCallTenant chose. The token mark (#3436) is for a caller that showed the token itself: never a member or a paired oracle. */
export function runInCallSpace<T>(extra: Extra, tenant: string | undefined, callback: () => T): T {
  const raw = extra?.requestInfo?.headers, given = process.env.ORACLE_TENANT_TOKEN?.trim();
  // Only stdio has neither headers nor a verified bearer; there the process was handed the token itself.
  const own = raw || extra?.authInfo ? toHeaders(raw) : new Headers(given ? { [TENANT_TOKEN_HEADER]: given } : {});
  const headers = memberTenant(extra) || peerOf(extra) ? new Headers() : own;
  return runWithTenant(tenant, () => withTokenMark(tenant, headers, callback));
}

function toHeaders(raw: McpHeaders | undefined): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(raw ?? {})) if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
  return headers;
}

export function tenantIdFromMcpArgs(args: Record<string, unknown>, fromRequest?: string): string | undefined {
  const explicit = explicitTenantArg(args);
  const fallback = process.env.ORACLE_TENANT_ID?.trim() || process.env.ORACLE_TENANT?.trim();
  const tenant = explicit || fromRequest || fallback || undefined;
  return tenant ? tenantIdFromHeaders(new Headers({ [TENANT_HEADER]: tenant })) : undefined;
}

export function stripMcpTenantArgs(args: Record<string, unknown>): Record<string, unknown> {
  const stripped = { ...args };
  for (const key of MCP_TENANT_ARG_KEYS) delete stripped[key];
  return stripped;
}

export function mcpTenantHeaders(tenantId: string | undefined): Record<string, string> {
  const trimmed = tenantId?.trim();
  if (!trimmed) return {};
  const validated = tenantIdFromHeaders(new Headers({ [TENANT_HEADER]: trimmed }));
  return validated ? { [TENANT_HEADER]: validated } : {};
}

/**
 * The X-Oracle-Tenant-Token the HTTP-proxy MCP path sends upstream with a call in `tenantId` (no tenant = default), #3316.
 * The upstream checks a token-protected tenant (and, with a default token, a no-header call) just like any request.
 * ORACLE_TENANT_TOKEN wins; else this process's own ORACLE_TENANT_TOKENS entry for the tenant, or its `*` entry. Over
 * HTTP the call's tenant was already checked here (mcpCallTenant); over stdio the caller holds this config itself.
 */
export function mcpTenantTokenHeaders(tenantId: string | undefined): Record<string, string> {
  const explicit = process.env.ORACLE_TENANT_TOKEN?.trim();
  if (explicit) return { [TENANT_TOKEN_HEADER]: explicit };
  let tokens: Record<string, string>;
  try { tokens = parseTenantTokens(); } catch { return {}; }
  const token = tokens[canonicalSpaceId(tenantId ?? '') || DEFAULT_TENANT_ID] ?? tokens['*']; // the map's keys are canonical ids (#3388)
  return token ? { [TENANT_TOKEN_HEADER]: token } : {};
}
