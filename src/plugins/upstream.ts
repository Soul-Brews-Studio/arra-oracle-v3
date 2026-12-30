/**
 * What arra passes on when a plugin's own process (its `server`, or a `proxy` target) answers a request.
 *
 * Where: the base decides scheme, host and port; the caller decides path and query only. `new URL(path, base)` does not hold that
 * (a path that starts with `//` or `/\` names another host), so the path is set on the base, and a target elsewhere is refused.
 *
 * What it learns about the caller: a credential of this arra (master token, API key, a space's, a member's, a peer's), the login the
 * trusted proxy put on the request and the session cookie stop here. Another Authorization goes through: a service may have keys of its own.
 * X-Forwarded-* and Forwarded stay, on purpose: they are how a service on this machine knows that the caller came from outside.
 */
import { isLiveMemberToken } from '@/connect/store.ts';
import { peerForToken } from '@/mcp/peer-tokens.ts';
import { TENANT_API_KEY_HEADER, TENANT_TOKEN_HEADER, parseTenantApiKeys, parseTenantTokens } from '@/middleware/tenant.ts';

type Env = Record<string, string | undefined>;
const MASTER_ENV = ['ARRA_API_TOKEN', 'ARRA_API_KEY', 'ORACLE_MCP_HTTP_TOKEN'];
const SPACE_ENV = ['ORACLE_TENANT_TOKENS', 'ORACLE_TENANT_API_KEYS', 'ORACLE_TENANT_TOKEN', 'ORACLE_API_TOKEN', 'ORACLE_SESSION_SECRET']; // the last signs a password session
/** This plugin's server is a whole arra on the same data (tools/maw-plugin): without the tokens it would stand open. */
const RUNS_ARRA = new Set(['arra']);

/** `path` as the caller sent it (still encoded) under `base`, or null when that is not a place on the base's own origin. */
export function upstreamUrl(base: string, path: string, search: string): URL | null {
  try {
    const target = new URL(base);
    const { origin } = target;
    target.pathname = `${target.pathname.replace(/\/+$/, '')}${path.startsWith('/') ? path : `/${path}`}`;
    target.search = search;
    return target.origin === origin ? target : null;
  } catch { return null; }
}

export const badUpstreamPath = () => Response.json({ ok: false, error: 'this path leads outside the plugin' }, { status: 400 });

function isOwnCredential(token: string, env: Env): boolean {
  if (MASTER_ENV.some((name) => env[name]?.trim() === token)) return true;
  try {
    return [parseTenantTokens(env.ORACLE_TENANT_TOKENS ?? ''), parseTenantApiKeys(env.ORACLE_TENANT_API_KEYS ?? '')].some((map) => Object.values(map).includes(token))
      || !!peerForToken(token) || isLiveMemberToken(token);
  } catch { return true; } // cannot be told: it stays here
}

/** The caller's headers for `plugin`'s process, without what belongs to this arra. */
export function upstreamHeaders(request: Request, plugin: string, env: Env = process.env): Headers {
  const headers = new Headers(request.headers);
  for (const name of [...headers.keys()]) if (name.startsWith('tailscale-')) headers.delete(name);
  for (const name of ['host', 'cookie', 'x-arra-peer-ip', TENANT_TOKEN_HEADER]) headers.delete(name);
  if (RUNS_ARRA.has(plugin)) return headers;
  for (const name of ['authorization', TENANT_API_KEY_HEADER]) {
    const token = headers.get(name)?.replace(/^\s*(?:Bearer|Basic)\s+/i, '').trim();
    if (token && isOwnCredential(token, env)) headers.delete(name);
  }
  return headers;
}

/** The environment a plugin's process starts with: arra's, without its tokens. A plugin that needs one gets it through its own setting. */
export function pluginProcessEnv(plugin: string, env: Env = process.env): Record<string, string> {
  const dropped = RUNS_ARRA.has(plugin) ? [] : [...MASTER_ENV, ...SPACE_ENV];
  return Object.fromEntries(Object.entries(env).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && !dropped.includes(entry[0])));
}
