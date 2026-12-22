import { Elysia } from 'elysia';
import { PEER_IP_HEADER } from '../arra/net.ts';
import { rememberRequestId, requestIdFor } from './correlation.ts';
import { allowedCorsOrigin, parseCorsOrigins } from './cors.ts';

export const API_VERSION = 'v1';
export const API_VERSION_HEADER = 'X-API-Version';
const API_PREFIX = '/api';
const VERSIONED_PREFIX = `${API_PREFIX}/${API_VERSION}`;
const INFRASTRUCTURE_PATHS = ['/api/health'];
const LEGACY_HOSTED_ORIGINS = new Set([
  'https://studio.buildwithoracle.com',
  'https://feed.buildwithoracle.com',
]);
const publicPaths = new WeakMap<Request, string>();

type FetchHandler = (request: Request) => Response | Promise<Response>;

type HeaderSet = { headers: Record<string, string | number> };

function setVersionHeader(set: HeaderSet): void {
  set.headers[API_VERSION_HEADER] = API_VERSION;
}

function isApiPath(pathname: string): boolean {
  return pathname === API_PREFIX || pathname.startsWith(`${API_PREFIX}/`);
}

function isVersionedApiPath(pathname: string): boolean {
  return pathname === VERSIONED_PREFIX || pathname.startsWith(`${VERSIONED_PREFIX}/`);
}

function isInfrastructurePath(pathname: string): boolean {
  return INFRASTRUCTURE_PATHS.includes(pathname);
}

export function apiRequestPath(request: Request): string {
  return publicPaths.get(request) ?? new URL(request.url).pathname;
}

function shouldServeLegacyHostedRequest(request: Request): boolean {
  const origin = allowedCorsOrigin(request.headers.get('origin'), parseCorsOrigins());
  return Boolean(origin && LEGACY_HOSTED_ORIGINS.has(origin));
}

function versionedLocation(request: Request): string | null {
  const url = new URL(request.url);
  if (
    !isApiPath(url.pathname)
    || isVersionedApiPath(url.pathname)
    || isInfrastructurePath(url.pathname)
  ) return null;
  if (shouldServeLegacyHostedRequest(request)) return null;
  const suffix = url.pathname.slice(API_PREFIX.length);
  url.pathname = `${VERSIONED_PREFIX}${suffix}`;
  // Behind an https proxy on this machine (tailscale serve) request.url is http://127.0.0.1:<port>;
  // redirecting there sent the browser to plain http on the https port. Use what the proxy saw.
  const peer = request.headers.get(PEER_IP_HEADER) ?? '';
  const proto = request.headers.get('x-forwarded-proto');
  const host = request.headers.get('x-forwarded-host');
  if ((peer === '127.0.0.1' || peer === '::1' || peer === '::ffff:127.0.0.1') && proto && host && /^https?$/.test(proto)) {
    url.protocol = `${proto}:`;
    url.host = host;
  }
  return url.toString();
}

function rewriteVersionedRequest(request: Request): Request {
  const url = new URL(request.url);
  if (!isVersionedApiPath(url.pathname)) return request;
  const publicPath = url.pathname;
  const suffix = url.pathname.slice(VERSIONED_PREFIX.length);
  url.pathname = `${API_PREFIX}${suffix}`;
  const rewritten = new Request(url.toString(), request);
  publicPaths.set(rewritten, publicPath);
  rememberRequestId(rewritten, requestIdFor(request));
  return rewritten;
}

function withVersionHeader(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set(API_VERSION_HEADER, API_VERSION);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function redirectResponse(location: string, request: Request): Response {
  const origin = allowedCorsOrigin(request.headers.get('origin'), parseCorsOrigins());
  const headers: Record<string, string> = {
    Location: location,
    [API_VERSION_HEADER]: API_VERSION,
  };
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Credentials'] = 'true';
    headers.Vary = 'Origin';
  }
  return new Response(null, {
    status: 308,
    headers,
  });
}

export function createApiVersionHeaderMiddleware() {
  return new Elysia({ name: 'api-version-header' })
    .onAfterHandle({ as: 'global' }, function apiVersionOnAfterHandle({ set }) {
      setVersionHeader(set);
    })
    .onError({ as: 'global' }, function apiVersionOnError({ set }) {
      setVersionHeader(set);
    });
}

export async function handleApiVersionedRequest(
  request: Request,
  next: FetchHandler,
): Promise<Response> {
  const location = versionedLocation(request);
  if (location) return redirectResponse(location, request);
  return withVersionHeader(await next(rewriteVersionedRequest(request)));
}

export function createApiVersionedFetch(next: FetchHandler): FetchHandler {
  return (request) => handleApiVersionedRequest(request, next);
}
