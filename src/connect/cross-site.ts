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

/**
 * For a READ that starts something or returns transcripts, asked by a login alone: crossOriginRefusal, and the request must also show that
 * one of this site's own pages sent it. A read carries no Origin, a browser leaves Sec-Fetch-Site out over plain http, and an address opened
 * from another program says `none`; the browser would act as the person in all three. The Referer of our own page is accepted instead.
 * Being on our page is not enough: a picture or a link in a note somebody else wrote is same-origin too. So the request also carries the header
 * Studio's own fetch adds (frontend/shared-ui/src/space.ts), which a picture, a link or a frame cannot.
 */
export const STUDIO_FETCH = { name: 'x-requested-with', value: 'arra-studio' } as const;
export function ownPageRefusal(request: Request): string | null {
  const refused = crossOriginRefusal(request);
  if (refused) return refused;
  const { headers } = request;
  const byStudio = headers.get(STUDIO_FETCH.name) === STUDIO_FETCH.value ? null
    : "Refused: a login opens this only for Studio's own code, not for a link or a picture. If this is Studio, reload the page: an older one does not say so. Or send the master token as a Bearer.";
  if (headers.get('sec-fetch-site') === 'same-origin' || (!headers.has('sec-fetch-site') && headers.has('origin'))) return byStudio;
  let from = '';
  try { from = new URL(headers.get('referer') ?? '').host; } catch { /* none sent */ }
  if (!headers.has('sec-fetch-site') && from && from === (headers.get('host') ?? new URL(request.url).host)) return byStudio;
  return 'Refused: a login opens this only from a page of this Studio. Open it there, or send the master token as a Bearer.';
}
