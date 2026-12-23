/**
 * Is an API base URL on this machine (#3383)? Used before a client attaches the server's master token:
 * the base can come from a repo-local .arra/config.json or --at, so a non-loopback host must never get it.
 * Only the literal hosts count (127.0.0.0/8, ::1, localhost); a name like evil.localhost does not count.
 *
 * The maw plugins carry a copy of this file, so it imports nothing (tests/build/token-stays-on-this-machine.test.ts).
 */
export function isLoopbackBase(base: string | null | undefined): boolean {
  if (!base) return false;
  let host: string;
  try { host = new URL(base).hostname.toLowerCase(); } catch { return false; }
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
  if (host === 'localhost' || host === '::1') return true;
  const m = /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  return !!m && [m[1], m[2], m[3]].every((n) => Number(n) <= 255);
}

/**
 * Does the server ask for its owner here (src/server/store-admin.ts)? A client that holds two tokens sends ORACLE_MCP_HTTP_TOKEN first on such a
 * path, to a server on this machine. By path only: every write under these, and the reads named here. `path` may carry /v1 and a query.
 * `PATCH /api/doc/:id` asks for the owner too and is not here, since a new note under /api/doc is anybody's: its one client, import-obsidian, says so itself.
 */
const OWNER_WRITES = /^\/api\/(v1\/)?(menu|tiers|content-types|settings|plugins|vector|indexer|vault|tenants|send|verify|arra|connect|auth\/passkeys?)(\/|\?|$)/;
const OWNER_READS = /^\/api\/(v1\/)?(vector\/export(\/.*)?|verify|arra\/discover)\/?(\?|$)/;
export const ownerRoute = (path: string, method = 'GET'): boolean => (/^(GET|HEAD)$/i.test(method) ? OWNER_READS : OWNER_WRITES).test(path);

/**
 * Which token a client sends: the one order of every client. ORACLE_MCP_HTTP_TOKEN goes to a server on this machine only, and first where that server
 * asks for its owner (`owner`) or where both other tokens are set, since neither of those opens the door of the other. ARRA_API_KEY goes elsewhere for
 * the MCP proxy only (`keyAnywhere`), ARRA_API_TOKEN wherever the operator points the client.
 */
export function tokenToSend(env: Record<string, string | undefined>, { loopback, owner = false, keyAnywhere = false }: { loopback: boolean; owner?: boolean; keyAnywhere?: boolean }): string | undefined {
  const mcp = (loopback && env.ORACLE_MCP_HTTP_TOKEN?.trim()) || undefined, api = env.ARRA_API_TOKEN?.trim(), key = ((loopback || keyAnywhere) && env.ARRA_API_KEY?.trim()) || undefined;
  return ((owner || (api && key)) && mcp) || api || key || mcp;
}

/**
 * From now on this process asks the host of `url` directly, if it is this machine: Bun sends a request to 127.0.0.1 through HTTP_PROXY, http_proxy
 * and the like too, unless NO_PROXY names the host as it is written in the URL. `proxy: ''` in the fetch options does not switch it off. Bun reads the
 * variables at each request and takes no_proxy where both are set, so both get the host, and one that is not set starts from the other.
 */
export function askDirectly(url: string): void {
  if (!isLoopbackBase(url)) return;
  const host = new URL(url).hostname;
  const { NO_PROXY, no_proxy } = process.env;
  for (const [name, now] of [['NO_PROXY', NO_PROXY || no_proxy], ['no_proxy', no_proxy || NO_PROXY]] as const) {
    const hosts = (now ?? '').split(',').map((part) => part.trim()).filter(Boolean);
    if (!hosts.includes('*') && !hosts.includes(host)) hosts.push(host);
    process.env[name] = hosts.join(',');
  }
}
/** The three names a server on this machine is asked by; for the server itself, whose plugins ask it with the token of their caller. */
export const askThisMachineDirectly = (): void => ['localhost', '127.0.0.1', '[::1]'].forEach((host) => askDirectly(`http://${host}`));

const CREDENTIALS = ['authorization', 'x-api-key', 'x-oracle-tenant-token'];

const MAX_REDIRECTS = 3;

/**
 * `fetch` for a request that may carry a token. With one, no proxy stands between this process and a server on this machine, and a redirect is
 * followed on the same origin only (core answers /api/x with a 308 to /api/v1/x): Bun drops Authorization when the origin changes, but takes every
 * other header (a space's token) and the body along. `secretInBody`: no such header, and still not for anybody else (an invite's code).
 */
export async function tokenFetch(url: string, init: RequestInit = {}, secretInBody = false): Promise<Response> {
  const headers = new Headers(init.headers);
  if (!secretInBody && !CREDENTIALS.some((name) => headers.has(name))) return fetch(url, init);
  askDirectly(url);
  const { origin } = new URL(url), reads = /^(GET|HEAD)$/i.test(init.method ?? 'GET');
  for (let hop = 0, current = url; ; hop++) {
    const response = await fetch(current, { ...init, redirect: 'manual' });
    const { status } = response, location = response.headers.get('location');
    if (status < 300 || status > 399 || !location) return response;
    await response.body?.cancel().catch(() => {});
    const next = new URL(location, current);
    // 307 and 308 keep method and body; any other one would turn a write into a read
    if (next.origin !== origin || hop >= MAX_REDIRECTS || !(reads || status === 307 || status === 308)) {
      throw new Error(`${origin} answered with a redirect (${status}); it was not followed, since this request carries a ${secretInBody ? 'secret' : 'token'}`);
    }
    current = next.href;
  }
}
