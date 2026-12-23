import { isLoopbackBase, ownerRoute, tokenFetch } from './loopback-base.ts';

const DEFAULT_API_BASE = 'http://localhost:47778';

export type Args = string[];
export type Flags = Record<string, string | boolean>;
export type ParsedArgs = { flags: Flags; positionals: string[] };

export function parseArgs(args: Args): ParsedArgs {
  const flags: Flags = {};
  const positionals: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    const value = args[i];
    if (!value.startsWith('--')) {
      positionals.push(value);
      continue;
    }
    const raw = value.slice(2);
    const equals = raw.indexOf('=');
    const key = (equals >= 0 ? raw.slice(0, equals) : raw).replace(/-/g, '_');
    if (equals >= 0) flags[key] = raw.slice(equals + 1);
    else if (args[i + 1] && !args[i + 1].startsWith('--')) flags[key] = args[++i];
    else flags[key] = true;
  }
  return { flags, positionals };
}

export function flag(parsed: ParsedArgs, name: string): string | undefined {
  const value = parsed.flags[name.replace(/-/g, '_')];
  if (value === undefined || value === false) return undefined;
  return value === true ? 'true' : String(value);
}

export function resolveApiBase(env: Record<string, string | undefined> = process.env): string {
  return (env.ARRA_API || env.ORACLE_API || DEFAULT_API_BASE).replace(/\/+$/, '');
}

/** `owner`: the server asks for its owner there, so ORACLE_MCP_HTTP_TOKEN goes first. */
export function authHeaders(env: Record<string, string | undefined> = process.env, owner = false): Record<string, string> {
  // ARRA_API_KEY and ORACLE_MCP_HTTP_TOKEN (the store-admin credentials) go to loopback only (#3383, #3388); ARRA_API_TOKEN keeps its reach
  const loopback = isLoopbackBase(resolveApiBase(env));
  const token = (owner && loopback && env.ORACLE_MCP_HTTP_TOKEN?.trim()) || env.ARRA_API_TOKEN?.trim() || (loopback ? env.ARRA_API_KEY?.trim() || env.ORACLE_MCP_HTTP_TOKEN?.trim() : undefined);
  return token ? { authorization: `Bearer ${token}` } : {};
}

function messageFromPayload(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== 'object') return fallback;
  const record = payload as Record<string, unknown>;
  if (typeof record.error === 'string') return record.error;
  if (typeof record.message === 'string') return record.message;
  return fallback;
}

export async function requestText(path: string, init: RequestInit = {}): Promise<string> {
  const base = resolveApiBase();
  let response: Response;
  try {
    response = await tokenFetch(`${base}${path}`, {
      ...init,
      headers: { accept: '*/*', ...authHeaders(process.env, ownerRoute(path, init.method)), ...(init.headers as Record<string, string> | undefined) },
    });
  } catch (error) {
    throw new Error(`Cannot reach ARRA at ${base}: ${error instanceof Error ? error.message : String(error)}`);
  }
  const text = await response.text();
  if (response.ok) return text;
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = null;
  }
  const unsent = (response.status === 401 || response.status === 403) && !isLoopbackBase(base) && !authHeaders().authorization;
  throw new Error(`${path} returned ${response.status}: ${messageFromPayload(payload, text || response.statusText)}${unsent ? " Set ARRA_API_TOKEN to that server's master token where maw runs: no other token goes to another machine." : ''}`);
}

export async function requestJson<T>(path: string): Promise<T> {
  const text = await requestText(path, { headers: { accept: 'application/json' } });
  return (text ? JSON.parse(text) : {}) as T;
}
