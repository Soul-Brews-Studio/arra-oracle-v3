// What core's hooks do for core routes and the runtime-routes mount would otherwise skip: it answers plugin routes
// in an onRequest hook, before any onBeforeHandle / onAfterHandle runs (#3152). So the mount calls these itself.
// Same checks, same 401 bodies (src/middleware/auth.ts, src/server/api-token-auth.ts), same headers (security-headers.ts,
// server-hooks.ts). The plugin's own response body is never touched.
import { apiKeyAuthFailure, apiKeyUnauthorizedResponse } from '../middleware/auth.ts';
import { securityHeaderEntries } from '../middleware/security-headers.ts';
import { CACHE_HEADER_ENTRIES } from '../middleware/server-hooks.ts';
import { isApiAuthorized, isApiTokenEnabled, isPluginPathProtected, unauthorizedApiResponse } from '../server/api-token-auth.ts';

/** A 401 when the request fails ARRA_API_KEY or ARRA_API_TOKEN auth, else undefined. Nothing set = never blocks. */
export function pluginAuthFailure(request: Request): Response | undefined {
  const keyFailure = apiKeyAuthFailure(request);
  if (keyFailure) return unauthorized(apiKeyUnauthorizedResponse(keyFailure));
  const pathname = new URL(request.url).pathname;
  if (isApiTokenEnabled() && isPluginPathProtected(pathname) && !isApiAuthorized(request)) {
    return unauthorized(unauthorizedApiResponse());
  }
  return undefined;
}

// Core's 401 is an Elysia object answer: JSON with `application/json`, no charset suffix.
function unauthorized(body: unknown): Response {
  return withCoreHeaders(new Response(JSON.stringify(body), { status: 401, headers: { 'content-type': 'application/json' } }));
}

/** The response with the security, cache and referrer headers core puts on every answer. */
export function withCoreHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of [...securityHeaderEntries(), ...CACHE_HEADER_ENTRIES]) headers.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
