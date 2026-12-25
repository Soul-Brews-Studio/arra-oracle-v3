import { timingSafeEqual } from 'crypto';
import { Elysia } from 'elysia';
import { apiErrorResponse } from './errors.ts';
import { peerForToken } from '../mcp/peer-tokens.ts';
import { isLiveMemberToken } from '../connect/store.ts';
import { holdsMcpToken, sharedMasterValue } from './all-spaces.ts';

const HEALTH_BYPASS_PATH = '/api/health';
/** "Connect my AI": a person with no token yet must reach it to get one; each of its routes checks who is asking. */
const CONNECT_PATH = '/api/connect';

type AuthFailureReason = 'missing' | 'invalid';
type BearerAuth = { present: boolean; token: string };

export function configuredApiKey(): string {
  return process.env.ARRA_API_KEY?.trim() ?? '';
}

export function isApiKeyAuthEnabled(): boolean {
  return configuredApiKey().length > 0;
}

export function isApiKeyAuthBypassed(pathname: string): boolean {
  return [HEALTH_BYPASS_PATH, CONNECT_PATH].some((root) => pathname === root || pathname.startsWith(`${root}/`));
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function bearerAuth(request: Request): BearerAuth {
  const value = request.headers.get('authorization')?.trim() ?? '';
  if (!value) return { present: false, token: '' };
  const token = value.match(/^Bearer\s+([^\s,]+)\s*$/i)?.[1] ?? '';
  return { present: true, token };
}

export function isApiKeyAuthorized(request: Request): boolean {
  const expected = configuredApiKey();
  if (!expected) return true;
  const token = bearerAuth(request).token;
  return token.length > 0 && safeEqual(token, expected);
}

export function apiKeyUnauthorizedResponse(reason: AuthFailureReason, request?: Request) {
  return apiErrorResponse('api_key_auth_required', 401, {
    reason,
    message: (request && sharedMasterValue(request.headers)) || (reason === 'missing' ? 'Authorization: Bearer token required' : 'Invalid API key'),
  });
}

/** Why a request fails the ARRA_API_KEY check, or null when it passes (no key set, health path, the right bearer, or the master token). */
export function apiKeyAuthFailure(request: Request): AuthFailureReason | null {
  const key = configuredApiKey();
  if (!key || isApiKeyAuthBypassed(new URL(request.url).pathname)) return null;
  const auth = bearerAuth(request);
  if ((auth.token && safeEqual(auth.token, key)) || holdsMcpToken(request.headers)) return null;
  // A paired oracle carries its own token, not the API key: it may reach /mcp only, where the MCP verifier and the
  // peer policy decide (src/mcp/peer-policy.ts). Without this a server with ARRA_API_KEY refused every peer (#3167).
  if (auth.token && new URL(request.url).pathname.replace(/\/+$/, '') === '/mcp' && (peerForToken(auth.token) || isLiveMemberToken(auth.token))) return null;
  return auth.present ? 'invalid' : 'missing';
}

export function createApiKeyAuthMiddleware() {
  return new Elysia().onBeforeHandle({ as: 'global' }, function authOnBeforeHandle({ request, set }) {
    const failure = apiKeyAuthFailure(request);
    if (!failure) return;
    set.status = 401;
    return apiKeyUnauthorizedResponse(failure, request);
  });
}
