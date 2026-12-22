// The browser half of the cross-site check, shared by Connect and the store-admin gate (src/server/store-admin.ts).
// A Tailscale login is ambient (tailscale serve adds it for whoever the browser is), so a web page the person opens must
// not be able to act as them.

/**
 * Refuses a request the browser says is cross-site (Sec-Fetch-Site), or, with no such header, whose Origin is not this host.
 * With neither header the request is fine (curl, the CLI, an old browser): a page of another site can read an answer only through a CORS
 * request, and that always carries Origin.
 * It does not look at the body type: a caller that sends no body (Studio's reload and test buttons) passes. Null when it is fine.
 */
export function crossOriginRefusal(request: Request): string | null {
  const site = request.headers.get('sec-fetch-site');
  const origin = request.headers.get('origin');
  if (site) {
    if (site !== 'same-origin' && site !== 'none') return `Refused: this request came from another site (${site}).`;
  } else if (origin) {
    const host = request.headers.get('host') ?? new URL(request.url).host;
    const allowed = [host, request.headers.get('x-forwarded-host')].filter(Boolean);
    let from = '';
    try { from = new URL(origin).host; } catch { /* Origin: null (a sandboxed frame) */ }
    if (!from || !allowed.includes(from)) return 'Refused: this request came from another origin.';
  }
  return null;
}
