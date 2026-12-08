import { Elysia } from 'elysia';

const HSTS_VALUE = 'max-age=31536000; includeSubDomains';

type MutableHeaders = Record<string, string | number | string[]>;

export function isHstsEnabled(value = process.env.ARRA_HSTS): boolean {
  return value?.trim().toLowerCase() === 'true';
}

/** The security headers every answer carries, as [name, value] pairs (shared with plugin routes, src/plugins/route-guard.ts). */
export function securityHeaderEntries(hstsEnabled = isHstsEnabled()): [string, string][] {
  const entries: [string, string][] = [['X-Content-Type-Options', 'nosniff'], ['X-Frame-Options', 'DENY'], ['X-XSS-Protection', '0']];
  if (hstsEnabled) entries.push(['Strict-Transport-Security', HSTS_VALUE]);
  return entries;
}

function applySecurityHeaders(headers: MutableHeaders, hstsEnabled: boolean): void {
  for (const [name, value] of securityHeaderEntries(hstsEnabled)) headers[name] = value;
}

export function createSecurityHeadersMiddleware(hstsEnabled = isHstsEnabled()) {
  return new Elysia({ name: 'security-headers' })
    .onAfterHandle({ as: 'global' }, function securityHeadersOnAfterHandle({ set }) {
      applySecurityHeaders(set.headers, hstsEnabled);
    })
    .onError({ as: 'global' }, function securityHeadersOnError({ set }) {
      applySecurityHeaders(set.headers, hstsEnabled);
    });
}
