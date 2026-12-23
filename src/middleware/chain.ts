// Builds the middleware chain from the one ordered list in switches.ts (design phase 1,
// docs/design/core-middleware-extensions.md). The order of MIDDLEWARE is the order of the chain:
// fetch entries wrap outermost-first around app.fetch, app entries are .use()d top to bottom. Each name
// here must match an entry there; assertChainComplete() fails at load if one side has a name the other lacks.
import { Elysia } from 'elysia';
import { swagger } from '@elysiajs/swagger';
import pkg from '../../package.json' with { type: 'json' };
import { createOpenApiSwaggerConfig } from '../openapi/index.ts';
import { createMetricsLifecycle } from '../routes/metrics/metrics.ts';
import { createApiKeyAuthMiddleware } from './auth.ts';
import { createApiVersionHeaderMiddleware, createApiVersionedFetch } from './api-version.ts';
import { createBodyLimitMiddleware } from './body-limit.ts';
import { createCompressMiddleware } from './compress.ts';
import { createContentTypeMiddleware } from './content-type.ts';
import { createCorrelationMiddleware } from './correlation.ts';
import { createCorsMiddleware, createPrivateNetworkPreflightMiddleware } from './cors.ts';
import { createCrossSiteWritesFetch } from './cross-site-writes.ts';
import { createDbContextFetch } from './db-context.ts';
import { createRequestDedupFetch } from './dedup.ts';
import { createErrorMiddleware } from './errors.ts';
import { createEtagMiddleware } from './etag.ts';
import { createParamDecodeMiddleware } from './param-decode.ts';
import { createRequestLoggingMiddleware } from './request-logger.ts';
import { createResponseFormatMiddleware } from './response-format.ts';
import { createSecurityHeadersMiddleware } from './security-headers.ts';
import { createApiTokenMiddleware, createCacheHeadersMiddleware } from './server-hooks.ts';
import { createSpaMiddleware } from './spa.ts';
import { createTenantFetch, createTenantMiddleware } from './tenant.ts';
import { allSpacesRefusal } from './all-spaces.ts';
import { createDefaultTenantFetch } from './default-tenant.ts';
import { standingOf } from '../plugins/route-guard.ts';
import { askedBy } from '../plugins/standing.ts';
import { createSpaceCreateFetch } from './space-create.ts';
import { createRequestTimeoutFetch } from './timeout.ts';
import { createRoutedPathFetch } from './routed-path.ts';
import { createTelemetry, fetchLayer, MIDDLEWARE, mw } from './switches.ts';

type FetchHandler = (request: Request) => Response | Promise<Response>;

/** How to make each app-layer middleware, by its name in MIDDLEWARE. */
export const APP_MAKERS: Record<string, () => unknown> = {
  'request-logger': () => createRequestLoggingMiddleware(),
  correlation: () => createCorrelationMiddleware(),
  tenant: () => createTenantMiddleware(),
  'param-decode': () => createParamDecodeMiddleware(),
  'pna-preflight': () => createPrivateNetworkPreflightMiddleware(),
  cors: () => createCorsMiddleware(),
  'api-version-header': () => createApiVersionHeaderMiddleware(),
  'security-headers': () => createSecurityHeadersMiddleware(),
  'content-type': () => createContentTypeMiddleware(),
  'body-limit': () => createBodyLimitMiddleware(),
  'api-key-auth': () => createApiKeyAuthMiddleware(),
  metrics: () => createMetricsLifecycle(),
  swagger: () => swagger(createOpenApiSwaggerConfig(pkg.version)),
  'response-format': () => createResponseFormatMiddleware(),
  compress: () => createCompressMiddleware(),
  spa: () => createSpaMiddleware(),
  etag: () => createEtagMiddleware(),
  'api-token': () => createApiTokenMiddleware(),
  'cache-headers': () => createCacheHeadersMiddleware(),
  error: () => createErrorMiddleware(),
};

/** How to wrap app.fetch for each fetch-layer middleware, by its name in MIDDLEWARE. */
export const FETCH_WRAPS: Record<string, (next: FetchHandler) => FetchHandler> = {
  'routed-path': createRoutedPathFetch,
  timeout: (next) => createRequestTimeoutFetch(next),
  dedup: (next) => createRequestDedupFetch(next),
  'api-versioned': createApiVersionedFetch,
  'cross-site-writes': createCrossSiteWritesFetch,
  // X-Oracle-Tenant: * gate (#3299); a no-tenant request shows the default tenant's token where one is set (#3316)
  'tenant-fetch': (next) => createDefaultTenantFetch(createTenantFetch(next, (request) => allSpacesRefusal(request))),
  'space-create': createSpaceCreateFetch, // a write under an unknown space is an admin's (#3388)
  'db-context': createDbContextFetch,
};

/** Names in the list with no maker, and makers with no name in the list. Both must be empty. */
export function chainGaps() {
  const missing = MIDDLEWARE.filter((m) => !(m.layer === 'app' ? APP_MAKERS : FETCH_WRAPS)[m.name]).map((m) => m.name);
  const listed = new Set(MIDDLEWARE.map((m) => `${m.layer}:${m.name}`));
  const extra = [...Object.keys(APP_MAKERS).map((n) => `app:${n}`), ...Object.keys(FETCH_WRAPS).map((n) => `fetch:${n}`)].filter((k) => !listed.has(k));
  return { missing, extra };
}

function assertChainComplete(): void {
  const { missing, extra } = chainGaps();
  if (missing.length || extra.length) throw new Error(`middleware chain: no maker for [${missing}], not in the list [${extra}]`);
}
assertChainComplete();

/** Telemetry first (it wraps every hook), then every app-layer middleware in list order; switched-off ones are no-ops. */
export function useMiddlewareChain<A extends Elysia<any, any, any, any, any, any, any>>(app: A): A {
  app.use(createTelemetry() as any);
  for (const m of MIDDLEWARE) if (m.layer === 'app') app.use(mw(m.name, APP_MAKERS[m.name]) as any);
  return app;
}

/** app.fetch wrapped by the fetch-layer middleware, the first in the list outermost. */
export function wrapFetchChain(inner: FetchHandler): FetchHandler {
  const chain = MIDDLEWARE.filter((m) => m.layer === 'fetch').reduceRight((next, m) => fetchLayer(m.name, FETCH_WRAPS[m.name])(next), inner);
  return (request) => askedBy(standingOf(request), () => chain(request)); // no switch: what a plugin does for this request is done for its caller
}
