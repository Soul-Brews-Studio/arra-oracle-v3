/**
 * Chrome's Local Network Access (2026-12-09 root cause, Nat's hosted Studio): an https:// page may only reach
 * 127.0.0.1 / a LAN or tailnet address after the user allows "Local network access" for that site. Until then
 * Chrome stops the fetch before it leaves the page, and server headers (CORS, Access-Control-Allow-Private-Network)
 * no longer help. The gate used to call that "needs a local MCP" while the backend answered curl in 10 ms.
 */
export type LocalNetworkState = 'granted' | 'denied' | 'prompt' | 'unknown';

/** Does reaching `host` from a page on `pageProtocol` need the permission? https page + loopback / private host. */
export function needsLocalNetwork(host: string, pageProtocol: string): boolean {
  if (pageProtocol !== 'https:') return false;
  let hostname: string;
  try {
    hostname = new URL(/^[a-z]+:\/\//i.test(host) ? host : `http://${host}`).hostname;
  } catch {
    return false;
  }
  hostname = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local') || hostname === '::1') return true;
  const m = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(hostname);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)
    || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254);
}

type PermissionsLike = { query: (d: { name: string }) => Promise<{ state: string }> };

/** The site's permission, by the names Chrome has shipped it under; 'unknown' where the browser has none. */
export async function localNetworkPermission(
  permissions: PermissionsLike | undefined = (globalThis.navigator as { permissions?: PermissionsLike } | undefined)?.permissions,
): Promise<LocalNetworkState> {
  if (!permissions?.query) return 'unknown';
  for (const name of ['local-network-access', 'local-network']) {
    try {
      const { state } = await permissions.query({ name });
      if (state === 'granted' || state === 'denied' || state === 'prompt') return state;
    } catch {
      // this browser does not know the name: try the next one
    }
  }
  return 'unknown';
}
