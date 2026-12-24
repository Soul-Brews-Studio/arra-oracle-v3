// Every global middleware, by name, with an off switch: ORACLE_DISABLE_MIDDLEWARE=compress,etag,request-logger.
// The ones that keep tenants apart, check keys, cap bodies or turn errors into responses cannot be turned off;
// asking for it is refused and said at startup. GET /api/health -> middleware lists what is on, what is off,
// and what may be turned off, so an operator can see what the server is NOT doing.
// The list order IS the chain order: src/middleware/chain.ts builds the chain from it (fetch layer first).
import { Elysia } from 'elysia';
export { createTelemetry } from '../telemetry/otel.ts'; // ORACLE_OTEL=1, see src/telemetry/otel.ts

type Layer = 'fetch' | 'app';
type Entry = { name: string; layer: Layer; what: string; required?: string };

export const MIDDLEWARE: Entry[] = [
  { name: 'routed-path', layer: 'fetch', what: 'answers 400 unless the router and the gates read the same path', required: 'authentication: every gate decides by path' },
  { name: 'timeout', layer: 'fetch', what: 'answers 503 when a request runs past its deadline' },
  { name: 'dedup', layer: 'fetch', what: 'one in-flight GET shared by identical concurrent GETs' },
  { name: 'api-versioned', layer: 'fetch', what: '/api/v1/* rewrite', required: 'routing: /api/v1 paths would 404' },
  { name: 'cross-site-writes', layer: 'fetch', what: 'answers 403 to a write that a page of another site sends', required: 'browser security: such a page must not write here' },
  { name: 'tenant-fetch', layer: 'fetch', what: 'tenant context per request', required: 'tenant isolation' },
  { name: 'space-create', layer: 'fetch', what: 'answers 403 to a write under a space this server does not know, unless an admin sent it', required: 'tenant isolation: a new space is made by an admin' },
  { name: 'db-context', layer: 'fetch', what: 'per-tenant database per request', required: 'tenant isolation' },
  { name: 'request-logger', layer: 'app', what: 'one log line per request with its time' },
  { name: 'correlation', layer: 'app', what: 'X-Correlation-Id on every response' },
  { name: 'tenant', layer: 'app', what: 'reads and checks X-Oracle-Tenant', required: 'tenant isolation' },
  { name: 'param-decode', layer: 'app', what: 'decodes %2F, %3F and the other reserved escapes Elysia leaves in route params', required: 'ids with a slash would 404' },
  { name: 'pna-preflight', layer: 'app', what: 'Private Network Access preflight for the hosted Studio' },
  { name: 'cors', layer: 'app', what: 'CORS headers and preflight' },
  { name: 'api-version-header', layer: 'app', what: 'API version response header' },
  { name: 'security-headers', layer: 'app', what: 'CSP, frame and sniffing headers', required: 'browser security' },
  { name: 'content-type', layer: 'app', what: 'rejects bodies with the wrong content type' },
  { name: 'body-limit', layer: 'app', what: 'caps request body size', required: 'memory safety' },
  { name: 'api-key-auth', layer: 'app', what: 'API key check', required: 'authentication' },
  // spa answers in its onRequest hook, so it comes before metrics: a response from there never reaches the hooks
  // where metrics ends a request, and each one stayed "active" for good (240 on an idle server, 2026-12-08)
  { name: 'spa', layer: 'app', what: 'serves the Studio app shell to browsers' },
  { name: 'metrics', layer: 'app', what: 'request counters and timings for /api/metrics' },
  { name: 'swagger', layer: 'app', what: '/api/docs and the OpenAPI spec' },
  { name: 'response-format', layer: 'app', what: 'response envelope and format negotiation' },
  { name: 'compress', layer: 'app', what: 'gzip/brotli of large responses' },
  { name: 'etag', layer: 'app', what: 'ETag and 304 Not Modified' },
  { name: 'api-token', layer: 'app', what: 'API token check on protected /api paths', required: 'authentication' },
  { name: 'cache-headers', layer: 'app', what: 'no-store and Referrer-Policy on every answer', required: 'private answers must not be cached' },
  { name: 'error', layer: 'app', what: 'turns thrown errors into JSON responses', required: 'error responses' },
];

const BY_NAME = new Map(MIDDLEWARE.map((m) => [m.name, m]));

export function middlewareSwitches(env: Record<string, string | undefined> = process.env) {
  const asked = (env.ORACLE_DISABLE_MIDDLEWARE ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const off = asked.filter((n) => BY_NAME.has(n) && !BY_NAME.get(n)!.required);
  const refused = asked.filter((n) => BY_NAME.get(n)?.required).map((n) => ({ name: n, why: BY_NAME.get(n)!.required! }));
  const unknown = asked.filter((n) => !BY_NAME.has(n));
  return {
    on: MIDDLEWARE.filter((m) => !off.includes(m.name)).map((m) => m.name),
    off, refused, unknown,
    canDisable: MIDDLEWARE.filter((m) => !m.required).map((m) => ({ name: m.name, layer: m.layer, what: m.what })),
    howTo: 'ORACLE_DISABLE_MIDDLEWARE=<name>,<name> then restart',
  };
}

export function middlewareEnabled(name: string, env: Record<string, string | undefined> = process.env): boolean {
  return !middlewareSwitches(env).off.includes(name);
}

/** The middleware plugin, or an empty plugin when it is switched off. */
export function mw<T>(name: string, make: () => T): T | Elysia<any> {
  return middlewareEnabled(name) ? make() : new Elysia({ name: `middleware-off:${name}` });
}

/** A fetch wrapper, or the identity when it is switched off. */
export function fetchLayer<W extends (inner: any, ...rest: any[]) => any>(name: string, wrap: W): W {
  return middlewareEnabled(name) ? wrap : (((inner: unknown) => inner) as W);
}

/** One startup line per state, so what is off is never a surprise. */
export function logMiddlewareSwitches(log: (line: string) => void = console.log, env = process.env): void {
  const s = middlewareSwitches(env);
  if (s.off.length) log(`Middleware: ${s.on.length} on, OFF: ${s.off.join(', ')} (ORACLE_DISABLE_MIDDLEWARE)`);
  else log(`Middleware: all ${s.on.length} on; can switch off: ${s.canDisable.map((m) => m.name).join(', ')}`);
  for (const r of s.refused) log(`Middleware: refused to switch off ${r.name} (needed for ${r.why})`);
  if (s.unknown.length) log(`Middleware: unknown names ignored: ${s.unknown.join(', ')}`);
}
