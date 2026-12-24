// The outermost fetch layer: answers 400 unless the path the router will match is the path every gate reads (#3388).
// Elysia finds the path by position in request.url (the first '/' from index 11, node_modules/elysia/dist/dynamic-handle.mjs and
// the compiled handler alike); the token layer, the tenant layer and the store-admin gates read new URL(request.url).pathname.
// The two must name the same path, or a gate decides about one route while another one runs. A request whose URL does not
// parse, or carries a user or password in it, is refused here too: the /api/v1 rewrite cannot rebuild such a request.
type FetchHandler = (request: Request) => Response | Promise<Response>;

/** Where Elysia starts reading the path. Keep in step with the router: tests/unit/middleware/routed-path-matches-router.test.ts. */
const ROUTER_PATH_SEARCH_FROM = 11;

/** The path the router will match for this URL, or null when it finds none. Like the router, it ends the path at '?' and nowhere else. */
export function routerPath(url: string): string | null {
  const start = url.indexOf('/', ROUTER_PATH_SEARCH_FROM);
  if (start === -1) return null;
  const rest = url.slice(start);
  const end = rest.indexOf('?');
  return end === -1 ? rest : rest.slice(0, end);
}

/** True when the router and new URL() agree on the path, and the URL holds no credentials. */
export function routedPathAgrees(url: string): boolean {
  let parsed: URL;
  try { parsed = new URL(url); }
  catch { return false; }
  if (parsed.username || parsed.password) return false;
  return routerPath(url) === parsed.pathname;
}

export function badRequestUrlResponse(): Response {
  return new Response(JSON.stringify({ error: 'Bad request: the request URL or Host header is not one this server routes' }), {
    status: 400,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

export function createRoutedPathFetch(next: FetchHandler): FetchHandler {
  return (request) => (routedPathAgrees(request.url) ? next(request) : badRequestUrlResponse());
}
