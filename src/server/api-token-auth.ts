import { timingSafeEqual } from 'crypto';
import { holdsMcpToken, sharedMasterValue } from '../middleware/all-spaces.ts';
import { apiErrorResponse } from '../middleware/errors.ts';

/** /api/connect answers for itself (src/routes/connect/): a person with no token yet must reach it to GET one; its admin routes check the master token or an admin login. */
const OPEN_API_ROOTS = ['/api/health', '/api/docs', '/api/connect'];

export function apiToken() { return process.env.ARRA_API_TOKEN?.trim() || ''; }
export function isApiTokenEnabled() { return apiToken().length > 0; }

function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export function isOpenApiPath(pathname: string) {
  return OPEN_API_ROOTS.some((root) => pathname === root || pathname.startsWith(`${root}/`));
}

export function isApiPathProtected(pathname: string) {
  return pathname.startsWith('/api/') && !isOpenApiPath(pathname);
}

/** A plugin route can be mounted at any path, so every one is protected except the open roots (fail closed). */
export function isPluginPathProtected(pathname: string) {
  return !isOpenApiPath(pathname);
}

/** ARRA_API_TOKEN, or the master token where that is another one. */
export function isApiAuthorized(request: Request) {
  const configured = apiToken();
  if (!configured) return true;
  const auth = request.headers.get('authorization') ?? '';
  const bearer = auth.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  return Boolean(bearer && safeEqual(bearer, configured)) || holdsMcpToken(request.headers);
}

export function unauthorizedApiResponse(request?: Request) {
  return apiErrorResponse('api_auth_required', 401, { message: (request && sharedMasterValue(request.headers)) || 'ARRA API token required' });
}
