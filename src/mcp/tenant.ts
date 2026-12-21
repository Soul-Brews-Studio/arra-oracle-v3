import { DEFAULT_TENANT_ID, TENANT_HEADER, tenantIdFromHeaders, validateTenantToken } from '../middleware/tenant.ts';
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
  return MCP_TENANT_ARG_KEYS.map((key) => args[key]).find((value): value is string => typeof value === 'string' && value.trim().length > 0)?.trim();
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
  if (member) return member;
  const raw = extra?.requestInfo?.headers;
  const tenant = tenantIdFromMcpArgs(args, headerTenant(raw)); // throws on a malformed or "*" tenant, for a peer too
  if (peerOf(extra)) return tenantIdFromMcpArgs({}) ?? DEFAULT_TENANT_ID;
  if (explicitTenantArg(args)) validateTenantToken(toHeaders(raw), tenant);
  return tenant;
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
