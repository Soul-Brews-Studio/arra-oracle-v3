import type { ToolResponse } from '../tools/types.ts';
import { currentTenantId } from '../middleware/tenant.ts';
import { mcpTenantHeaders, mcpTenantTokenHeaders, stripMcpTenantArgs, tenantIdFromMcpArgs } from './tenant.ts';
import { mcpRestMapByName, type RemoteableMcpRestEntry } from '../tools/mcp-rest-map.ts';
import { isLoopbackBase, tokenFetch } from '../arra/loopback-base.ts';
import { isSessionTool } from './session-files-policy.ts';
import { withProxiedSearchTrace } from './proxy-search-trace.ts';

const EMBEDDED_API_VALUES = new Set(['embedded', 'embed', 'off', 'none', 'false', '0']);

type ProxyRequest = {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  query?: Record<string, unknown>;
  body?: unknown;
};

class OracleApiUnavailableError extends Error {
  constructor(baseUrl: string, cause: unknown) {
    const msg = cause instanceof Error ? cause.message : String(cause);
    super(
      `Cannot reach ARRA Oracle at ${baseUrl}\n` +
      `  → Is the server running? Try: bun run server  (in arra-oracle-v3 repo)\n` +
      `  → Set ORACLE_HTTP_URL=http://localhost:<port> for HTTP-proxy mode\n` +
      `  → Or unset ORACLE_HTTP_URL to use direct embedded mode\n` +
      `  Original: ${msg}`,
    );
    this.name = 'OracleApiUnavailableError';
  }
}

export function resolveOracleApiBase(): string | null {
  const trimmed = configuredApiBase();
  if (!trimmed || EMBEDDED_API_VALUES.has(trimmed.toLowerCase())) return null;
  return normalizeApiBase(trimmed);
}

function configuredApiBase(): string | null {
  for (const raw of [process.env.ORACLE_HTTP_URL, process.env.ORACLE_API, process.env.NEO_ARRA_API]) {
    const trimmed = raw?.trim();
    if (trimmed) return trimmed;
  }
  return null;
}

function cleanQueryValue(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed || undefined;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  // a list of keys (oracle_search tier: ["bible", "retro"]) travels as a comma list
  if (Array.isArray(value) && value.length > 0 && value.every((v) => typeof v === 'string' && v.trim())) return value.map((v) => v.trim()).join(',');
  return undefined;
}

function normalizeApiBase(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    url.search = '';
    url.hash = '';
    url.pathname = url.pathname.replace(/\/+$/, '');
    return url.toString().replace(/\/+$/, '');
  } catch {
    return raw.replace(/\/+$/, '') || null;
  }
}

function queryFromMap(input: Record<string, unknown>, entry: RemoteableMcpRestEntry): Record<string, string> {
  const query: Record<string, string> = {};
  for (const binding of entry.query ?? []) {
    const value = cleanQueryValue(input[binding.arg]);
    if (value !== undefined) query[binding.param] = value;
  }
  for (const binding of entry.staticQuery ?? []) query[binding.param] = binding.value;
  return query;
}

function appendQuery(pathname: string, query?: Record<string, unknown>): string {
  if (!query || Object.keys(query).length === 0) return pathname;
  const params = new URLSearchParams();
  for (const [key, raw] of Object.entries(query)) {
    const value = cleanQueryValue(raw);
    if (value !== undefined) params.set(key, value);
  }
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

function bodyFromMap(entry: RemoteableMcpRestEntry, args: Record<string, unknown>): unknown {
  switch (entry.body) {
    case undefined: return undefined;
    case 'args': return args;
    case 'args-except-path': return Object.fromEntries(Object.entries(args).filter(([k]) => !entry.pathParams?.includes(k)));
    case 'embedder-register': return { name: args.embedderName, endpoint: args.embedderEndpoint, model: args.embedderModel, enabled: args.embedderEnabled };
    case 'tools-toggle': {
      const key = args.action === 'enable' || args.action === 'disable' || args.action === 'set' ? args.action : null;
      return key ? { [key]: args.tools } : {};
    }
    case 'trace-link': return { nextId: args.nextTraceId };
    case 'trace-distill': {
      const { traceId: _traceId, ...body } = args;
      return body;
    }
  }
}

function pathForMap(entry: RemoteableMcpRestEntry, args: Record<string, unknown>): string | null {
  const template = entry.name === 'oracle_trace_get' && args.includeChain === true
    ? entry.pathVariants?.[0] ?? entry.path
    : entry.path;
  let path = template;
  for (const param of entry.pathParams ?? []) {
    const value = cleanQueryValue(args[param]);
    const required = path.includes(`:${param}`) && !path.includes(`:${param}?`);
    if (!value) {
      if (required) return null;
      path = path.replace(new RegExp(`/?:${param}\\?`), '');
      continue;
    }
    path = path.replace(`:${param}?`, encodeURIComponent(value)).replace(`:${param}`, encodeURIComponent(value));
  }
  return path || '/';
}

export function proxyRequestForTool(toolName: string, args: Record<string, unknown>): ProxyRequest | null {
  const base = mcpRestMapByName.get(toolName);
  if (!base?.remoteable) return null;
  const variant = base.variants?.find((v) => v.whenValue !== undefined ? args[v.whenArg] === v.whenValue : args[v.whenArg] !== undefined && args[v.whenArg] !== false && args[v.whenArg] !== '');
  const entry: RemoteableMcpRestEntry = variant ? { ...base, ...variant, body: variant.body, pathParams: variant.pathParams } : base;
  const path = pathForMap(entry, args);
  return path ? { method: entry.method, path, query: queryFromMap(args, entry), body: bodyFromMap(entry, args) } : null;
}

async function oracleApiFetch(baseUrl: string, apiPath: string, opts?: RequestInit): Promise<Response> {
  try {
    return await tokenFetch(`${baseUrl}${apiPath}`, opts);
  } catch (err) {
    throw new OracleApiUnavailableError(baseUrl, err);
  }
}

async function readHttpPayload(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try { return JSON.parse(text); } catch { return text; }
}

function toToolResponse(payload: unknown, isError = false): ToolResponse {
  return {
    content: [{ type: 'text', text: typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2) }],
    ...(isError ? { isError: true } : {}),
  };
}

/** The server wants its owner and this process had no token to show: say which one it reads, not only that it was refused. */
function withTokenHint(payload: unknown, status: number, sent: Record<string, string> | undefined, baseUrl: string): unknown {
  if ((status !== 401 && status !== 403) || sent?.authorization) return payload;
  const said = (payload as { error?: unknown } | null)?.error ?? payload;
  return `${typeof said === 'string' ? said : JSON.stringify(said)}\nThis MCP process sent no token to ${baseUrl.replace(/\/\/[^/@]*@/, '//')}. Set ARRA_API_TOKEN to that server's master token where this process starts (ORACLE_MCP_HTTP_TOKEN is sent only to a server on this machine), or connect to its /mcp address with the token instead.`;
}

function proxyHeaders(hasBody: boolean, tenantId?: string, baseUrl?: string | null, ownerOnly = false): Record<string, string> | undefined {
  // x-arra-client: the call is an agent's (an agents-only memory tier accepts new notes from it, src/routes/learn/tier.ts)
  const tenant = tenantId ?? currentTenantId();
  // The tenant's token rides along (#3316): a token-protected tenant, or default with a default token, is refused without it.
  const headers: Record<string, string> = { ...mcpTenantHeaders(tenant), ...mcpTenantTokenHeaders(tenant), 'x-arra-client': 'mcp' };
  if (hasBody) headers['content-type'] = 'application/json';
  // ORACLE_MCP_HTTP_TOKEN last: a server that sets only it still needs the proxy to prove it is the master (store-admin gate, #3383)
  // ARRA_API_TOKEN / ARRA_API_KEY go wherever the operator pointed the proxy (as before); ORACLE_MCP_HTTP_TOKEN only to loopback.
  // A plugin route for the owner only, and a write under /api/arra, ask for ORACLE_MCP_HTTP_TOKEN where both are set (plugins/route-guard.ts), so to loopback it goes first there.
  const mcpToken = isLoopbackBase(baseUrl) ? process.env.ORACLE_MCP_HTTP_TOKEN?.trim() : undefined;
  const token = (ownerOnly && mcpToken) || process.env.ARRA_API_TOKEN?.trim() || process.env.ARRA_API_KEY?.trim() || mcpToken;
  if (token) headers.authorization = `Bearer ${token}`;
  return Object.keys(headers).length ? headers : undefined;
}

/** One request to the server that owns the data, as the agent it is (tier-made tools, src/mcp/tier-tools.ts). */
export async function proxyRest(baseUrl: string, method: 'GET' | 'POST', path: string, body?: unknown, signal?: AbortSignal): Promise<{ ok: boolean; status: number; payload: unknown }> {
  const response = await oracleApiFetch(baseUrl, path, { method, headers: proxyHeaders(body !== undefined, currentTenantId(), baseUrl), body: body === undefined ? undefined : JSON.stringify(body), signal });
  return { ok: response.ok, status: response.status, payload: await readHttpPayload(response) };
}

export async function proxyToolCall(baseUrl: string | null, toolName: string, args: Record<string, unknown>, tenantId = tenantIdFromMcpArgs(args)): Promise<ToolResponse | null> {
  if (!baseUrl) return null;
  const cleanArgs = stripMcpTenantArgs(args);
  const proxyRequest = proxyRequestForTool(toolName, cleanArgs);
  if (!proxyRequest) return null;
  try {
    const headers = proxyHeaders(proxyRequest.body !== undefined, tenantId, baseUrl, isSessionTool(toolName) || proxyRequest.path.startsWith('/api/arra/')); // a plugin's closed route, and /api/arra (middleware/master-beside-layer.ts)
    const response = await oracleApiFetch(baseUrl, appendQuery(proxyRequest.path, proxyRequest.query), {
      method: proxyRequest.method,
      headers,
      body: proxyRequest.body === undefined ? undefined : JSON.stringify(proxyRequest.body),
    });
    const payload = withTokenHint(await readHttpPayload(response), response.status, headers, baseUrl);
    if (toolName !== 'oracle_search' || !response.ok) return toToolResponse(payload, !response.ok);
    return toToolResponse(await withProxiedSearchTrace(cleanArgs, payload, async (path, body) => {
      const saved = await oracleApiFetch(baseUrl, path, { method: 'POST', headers: proxyHeaders(true, tenantId, baseUrl), body: JSON.stringify(body) });
      return { ok: saved.ok, status: saved.status, payload: await readHttpPayload(saved) };
    }));
  } catch (err) {
    if (err instanceof OracleApiUnavailableError) return toToolResponse(err.message, true);
    throw err;
  }
}
