# HTTP Middleware Order

Source of truth: `src/server.ts`. Requests pass through outer fetch wrappers,
then the Elysia app pipeline. Keep docs in this file tied to concrete filenames
and env vars.

## Outer fetch path

`createStartedApp()` returns a fetch handler equivalent to:

```ts
fetch(request) => drainingResponseFor(request)
  ?? trackRequest(() => createRoutedPathFetch(
    createRequestTimeoutFetch(
      createRequestDedupFetch(
        createApiVersionedFetch(
          createCrossSiteWritesFetch(
            createTenantFetch(
              createSpaceCreateFetch(
                createDbContextFetch((request) => app.fetch(request))
              )
            )
          )
        )
      )
    )
  )(request))
```

The list in `src/middleware/switches.ts` is the order; `wrapFetchChain` (`src/middleware/chain.ts`) builds the wrappers from it.

Order:

1. `drainingResponseFor` / `trackRequest` (`src/lifecycle/shutdown.ts`)
   - Short-circuits during graceful shutdown and tracks in-flight requests.
2. `createRoutedPathFetch` (`src/middleware/routed-path.ts`)
   - Outermost wrapper, cannot be switched off. Answers 400 unless the path the router will match is the path the gates read
     (`new URL(request.url).pathname`); also refuses a URL that does not parse or carries a user or password.
3. `createRequestTimeoutFetch` (`src/middleware/timeout.ts`)
   - Config: `ARRA_REQUEST_TIMEOUT_MS`, default `30000`.
4. `createRequestDedupFetch` (`src/middleware/dedup.ts`)
   - Coalesces identical concurrent `GET`/`HEAD`: the key is the URL plus every request header.
5. `createApiVersionedFetch` (`src/middleware/api-version.ts`)
   - Rewrites `/api/v1/*` internally to `/api/*`; redirects unversioned API callers to `/api/v1/*` except the exact infrastructure path `/api/health`.
   - Temporary compatibility: hosted legacy Studio/Feed origins are allowed to call old unversioned API paths directly; localhost and CLI callers still receive 308 redirects.
6. `createCrossSiteWritesFetch` (`src/middleware/cross-site-writes.ts`, list name `cross-site-writes`, cannot be switched off)
   - A write that a page of another site sends is answered 403, on every route: [server-wide-writes.md](./server-wide-writes.md).
7. `createTenantFetch` (`src/middleware/tenant.ts`)
   - Config: `ORACLE_TENANT_TOKENS`, `ORACLE_TENANT_API_KEYS`, `ORACLE_PRIVATE_SPACES` (a space only its own token opens, left out of every all-spaces read: `docs/private-spaces.md`).
   - One spelling per space (#3388): an id is compared and stored lowercased, so `Blue`, `BLUE` and `blue` are the space `blue`, with one token entry, one directory under `tenants/` and one set of rows. The answer's `X-Oracle-Tenant` header carries the lowercased id. Two config entries for one space with different tokens are refused. Rows an earlier build stored under another case are not moved: search, list, read by id, traces, menu items and the audit log read them for their space (`src/db/space-spellings.ts`, read once per process). Not carried over, on purpose: settings, sign-in sessions, member tokens and unused invite links saved under another case (save, sign in, connect or invite again). Two things do follow the space, because dropping them would open it: a login an admin removed (`src/connect/blocks.ts` compares lowercased), and a sign-in lock turned on under another case, which stays on with its password until the space saves a lock setting of its own (`src/db/inherited-gate.ts`; two old cases that both turned a lock on leave the space locked until it is saved again (sign in with an enrolled passkey, which a store admin can enrol, and save a new password; the master token alone does not open a locked space's settings); the default space takes none from `Default`). `ARRA_CONNECT_SPACES` is read lowercased like the token maps. Still compared in the stored case: counts, edits and re-index of old-case rows (they are listed and found, not counted or changed), so a re-index of such a space adds lowercased rows beside the old ones.
   - Headers: `X-Oracle-Tenant`, `X-Oracle-Tenant-Token`; aliases `X-Tenant-ID`, `X-Org-Id`, `X-API-Key`.
   - `X-Oracle-Tenant: *` (all spaces), `src/middleware/all-spaces.ts`: here `allSpacesRefusal` checks the shape only (GET search/list, 400 otherwise) and marks the request; who may read every space (`allSpacesDenied`, 403) is decided in the two handlers, after api-key-auth and api-token.
8. `createSpaceCreateFetch` (`src/middleware/space-create.ts`, list name `space-create`, cannot be switched off)
   - Creating a space is an admin act (#3388). A write (any method but `GET`, `HEAD`, `OPTIONS`) whose space is not `default` and is not
     one this server knows (`src/middleware/named-spaces.ts`: an `ORACLE_TENANT_TOKENS` entry, an `ORACLE_TENANT_API_KEYS` entry, a
     `tenants` row, an `ORACLE_PRIVATE_SPACES` entry) is answered 403 `space "<id>" does not exist on this server; an admin creates it`,
     unless the caller is a store admin (`docs/admin-trust.md`). Reads of an unknown space stay 200 and empty and create no row.
   - Fails closed: when the list cannot be read in full (a token or key config that does not parse, a `tenants` table that cannot be
     read), every non-admin write under a named space is 403.
   - It answers before the app layer and puts the CORS headers of an allow-listed origin on the 403 itself (same function as the cors
     middleware). A request that `api-key-auth`, `api-token` or the bearer check of `/mcp` answers 401 anyway is let on, so a caller
     with no credential gets the same 401 for every space id.
   - Let on as reads: the POSTs that only read, sign-in and sign-out, and an invite being used (`src/middleware/space-create-reads.ts`,
     exact paths, the body decides where it must).
   - Every request it lets on for a non-admin under an unknown space (a `GET` too) runs inside a mark
     (`src/middleware/space-create-context.ts`); the plugin host refuses to store under that space, so a plugin route that stores on
     `GET` makes no space.
   - A refusal is logged (one line: method, path, space id, reason, no body) (`src/middleware/space-create-refused.ts`):
     this layer answers before the app's request logger.
   - On `/mcp` a member token or a paired oracle's token is let through here (the header names nothing for them); a member's own
     space is checked per tool call in `src/mcp/space-create.ts`.
9. `createDbContextFetch` (`src/middleware/db-context.ts`)
   - Stores request id context for DB tracing.
10. `app.fetch` (Elysia app below).

## Elysia app pipeline

Registered by `createApp()` in this order:

1. `createRequestLoggingMiddleware` (`src/middleware/request-logger.ts`)
   - Structured request log, redacts `authorization` and `proxy-authorization`.
   - A call a plugin answers never gets here; `src/plugins/call-log.ts` writes the same line for it (route, server, proxy, tool, plugin to plugin), with the declared path (`:id`) and no query.
   - `X-Oracle-Caller: nightly-check` ends the line with `caller=nightly-check`. It is a label anybody can send: it gives no right and nothing decides by it. 1 to 32 letters, digits, `.`, `_`, `:`, `-`; anything else is written as `caller=invalid`.
2. `createCorrelationMiddleware` (`src/middleware/correlation.ts`)
   - Adds `X-Request-Id`, `X-Response-Time`, and `x-correlation-id`.
3. `createTenantMiddleware` (`src/middleware/tenant.ts`)
   - Adds `X-Oracle-Tenant` response header or returns tenant config errors.
   - Then `createParamDecodeMiddleware` (`src/middleware/param-decode.ts`) finishes decoding route params: Elysia leaves `%2F` and the other reserved escapes encoded, so an id with a slash never matched.
4. `createPrivateNetworkPreflightMiddleware` then `createCorsMiddleware` (`src/middleware/cors.ts`)
   - Config: `ARRA_CORS_ORIGINS`, legacy `ORACLE_CORS_ORIGIN`, `CORS_ORIGIN`. The list is exact: no wildcard, no subdomain rule.
   - The store-admin gates answer in `onRequest`, which the CORS `afterHandle` hook never sees: their 401/403 gets the same headers
     from `denyStoreAdmin` (`src/server/store-admin-gate.ts`), for allow-listed origins only (`docs/admin-trust.md`).
5. `createApiVersionHeaderMiddleware` (`src/middleware/api-version.ts`)
   - Adds `X-API-Version: v1`.
6. `createSecurityHeadersMiddleware` (`src/middleware/security-headers.ts`)
   - Config: `ARRA_HSTS=true` adds HSTS.
7. `createContentTypeMiddleware` (`src/middleware/content-type.ts`)
   - Enforces JSON response negotiation.
8. `createBodyLimitMiddleware` (`src/middleware/body-limit.ts`)
   - Config: `ARRA_MAX_BODY_KB`, default `1024`.
9. `createApiKeyAuthMiddleware` (`src/middleware/auth.ts`)
   - Config: `ARRA_API_KEY`; bypasses `/api/health` only.
10. No rate limiter. arra does not cap requests (Nat, 2026-12-22): put the limits in the gateway in front of it (Kong, APISIX).
11. `createMetricsLifecycle` (`src/routes/metrics/metrics.ts`).
12. `swagger({ provider: 'swagger-ui', path: '/api/docs', specPath: '/api/docs/json' })`.
13. Response shaping: `createResponseFormatMiddleware`, `createCompressMiddleware`, `createEtagMiddleware`.
14. Inline legacy API-token guard (`src/server/api-token-auth.ts`)
    - Config: `ARRA_API_TOKEN`; exempts `/api/health` and `/api/docs` descendants.
15. Inline no-cache/referrer headers, then `createErrorMiddleware` (`src/middleware/errors.ts`).
16. `gatewayPlugin`, docs redirects, root route, API/MCP/menu modules, plugin route mount, then `createNotFoundMiddleware`.

## Verification

Use current source and tests, not stale docs:

```bash
grep -n "createRequestTimeoutFetch\|createRequestLoggingMiddleware\|swagger" src/server.ts
bun test --isolate tests/unit/integration/api-token-auth.test.ts
bunx tsc --noEmit
```
