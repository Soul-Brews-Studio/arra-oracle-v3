/** Addresses: what a person or a link writes, and the server Studio talks to when nobody chose one. */
// Backend host default. The studio is a thin client whose :47778 backend runs
// on the user's OWN machine, so the default is ALWAYS localhost:47778. Two
// overrides still win, in order:
//   1. import.meta.env.VITE_DEFAULT_HOST — build-time pin for a deployment.
//   2. an address the person confirmed — see host.ts.
// For LAN / multi-machine setups (e.g. a WireGuard peer at m5.wg, a bare IP),
// point at the backend with Change host, `?host=http://m5.wg:47778` (asks first) or
// a VITE_DEFAULT_HOST build pin — the default no longer derives from the page.
const ENV_DEFAULT =
  typeof import.meta !== 'undefined' &&
  (import.meta as { env?: { VITE_DEFAULT_HOST?: string } }).env?.VITE_DEFAULT_HOST;
// Served BY an arra backend (its ORACLE_FRONTEND_DIST, e.g. http://localhost:47944/): the backend is the
// page's own origin. The public studio domains and the vite dev/preview ports keep the localhost default.
export function selfServedOrigin(): string | null {
  if (typeof window === 'undefined' || !window.location) return null;
  const { hostname, port, origin, protocol } = window.location;
  if (protocol !== 'http:' && protocol !== 'https:') return null;
  if (/(?:\.buildwithoracle\.com|\.workers\.dev|\.pages\.dev)$/i.test(hostname)) return null;
  if (['5173', '4173', '3000'].includes(port)) return null;
  return origin;
}
const DEFAULT_HOST: string = ENV_DEFAULT || selfServedOrigin() || 'http://localhost:47778';

/** An address as a person or a link writes it -> its origin, or null when it is not a plain http(s) server address. */
export function hostOrigin(raw: string | null | undefined): string | null {
  const text = raw?.trim() ?? '';
  if (!text) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `http://${text}`); // bare host:port: arra serves plain HTTP
    return /^https?:$/.test(url.protocol) && url.hostname && !url.username && !url.password ? url.origin : null;
  } catch { return null; }
}
/** A public page of ours, never an arra server. */
export const isPublicPage = (origin: string): boolean => /\.(?:buildwithoracle\.com|workers\.dev)$/i.test(new URL(origin).hostname);
/** The address when an arra server can be there, else null: what Change host and a link accept. */
export function serverOrigin(raw: string | null | undefined): string | null {
  const origin = hostOrigin(raw);
  if (origin && new URL(origin).hostname.length > 253) return null; // longer than a name can be
  return origin && (origin === homeOrigin || !isPublicPage(origin)) ? origin : null;
}
/** The server Studio talks to when nobody chose one. */
export const homeOrigin: string = hostOrigin(DEFAULT_HOST) ?? 'http://localhost:47778';
