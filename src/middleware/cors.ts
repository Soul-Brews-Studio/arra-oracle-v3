import { Elysia } from 'elysia';
import {
  LEGACY_TENANT_HEADER,
  ORG_HEADER,
  TENANT_API_KEY_HEADER,
  TENANT_HEADER,
  TENANT_TOKEN_HEADER,
} from './tenant.ts';

const DEFAULT_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:4321',
  'http://127.0.0.1:4321',
  'https://god.buildwithoracle.com',
  'https://arra-oracle-studio.laris.workers.dev',
  'https://studio.buildwithoracle.com',
  'https://feed.buildwithoracle.com',
  'https://v4.buildwithoracle.com',
] as const;
const ALLOWED_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'] as const;
const ALLOWED_HEADERS = [
  'authorization',
  'content-type',
  'x-correlation-id',
  'x-request-id',
  'x-requested-with',
  TENANT_HEADER.toLowerCase(),
  TENANT_TOKEN_HEADER.toLowerCase(),
  TENANT_API_KEY_HEADER.toLowerCase(),
  ORG_HEADER.toLowerCase(),
  LEGACY_TENANT_HEADER.toLowerCase(),
] as const;
const MAX_AGE_SECONDS = '86400';
const PNA_REQUEST_HEADER = 'access-control-request-private-network';

export interface CorsPolicy {
  wildcard: false;
  origins: string[];
}

function configuredOrigins(): string | undefined {
  return process.env.ARRA_CORS_ORIGINS
    ?? process.env.ORACLE_CORS_ORIGIN
    ?? process.env.CORS_ORIGIN;
}

function splitCsv(value: string): string[] {
  return value.split(',').map((item) => item.trim()).filter(Boolean);
}

function normalizeOrigin(raw: string): string | null {
  const value = raw.trim();
  if (!value || value === '*' || value.toLowerCase() === 'null') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : null;
  } catch {
    return null;
  }
}

function allowedRequestHeaders(request: Request): string[] | null {
  const requested = request.headers.get('access-control-request-headers');
  if (!requested) return [...ALLOWED_HEADERS];
  const headers = [...new Set(splitCsv(requested).map((header) => header.toLowerCase()))];
  const allowed = new Set<string>(ALLOWED_HEADERS);
  return headers.every((header) => allowed.has(header)) ? headers : null;
}

function allowsRequestMethod(request: Request): boolean {
  const requested = request.headers.get('access-control-request-method');
  if (!requested) return true;
  return ALLOWED_METHODS.includes(requested.trim().toUpperCase() as typeof ALLOWED_METHODS[number]);
}

function wantsPrivateNetwork(request: Request): boolean {
  return request.headers.get(PNA_REQUEST_HEADER)?.trim().toLowerCase() === 'true';
}

export function parseCorsOrigins(value = configuredOrigins()): CorsPolicy {
  const rawOrigins = value?.trim() ? splitCsv(value) : [...DEFAULT_ORIGINS];
  const origins = [...new Set(rawOrigins.map(normalizeOrigin).filter((origin): origin is string => !!origin))];
  return {
    wildcard: false,
    origins,
  };
}

const TRUSTED_ORIGIN_SUFFIX = '.buildwithoracle.com';

function isTrustedSubdomain(origin: string): boolean {
  try {
    const url = new URL(origin);
    return url.protocol === 'https:' && (url.hostname.endsWith(TRUSTED_ORIGIN_SUFFIX) || url.hostname === TRUSTED_ORIGIN_SUFFIX.slice(1));
  } catch {
    return false;
  }
}

export function allowedCorsOrigin(origin: string | null | undefined, policy = parseCorsOrigins()): string | null {
  const normalized = origin ? normalizeOrigin(origin) : null;
  if (!normalized) return null;
  if (policy.origins.includes(normalized)) return normalized;
  return isTrustedSubdomain(normalized) ? normalized : null;
}

type MutableHeaders = Record<string, string | number | string[]>;

function appendVary(headers: MutableHeaders, value: string): void {
  const current = headers.Vary ?? headers.vary;
  const currentValue = current == null ? '' : Array.isArray(current) ? current.join(', ') : String(current);
  if (!currentValue) {
    headers.Vary = value;
    return;
  }
  const parts = currentValue.split(',').map((part: string) => part.trim().toLowerCase());
  if (!parts.includes(value.toLowerCase())) headers.Vary = `${currentValue}, ${value}`;
}

/**
 * Puts the CORS headers on an answer when the request's Origin is on the allow-list; nothing otherwise. Exported for the hooks that answer
 * in onRequest (the store-admin gate): the afterHandle and error hooks below never see those answers.
 */
export function applyCorsHeaders(
  headers: MutableHeaders,
  request: Request,
  policy: CorsPolicy = parseCorsOrigins(),
): boolean {
  const origin = allowedCorsOrigin(request.headers.get('origin'), policy);
  const allowedHeaders = allowedRequestHeaders(request);
  if (!origin || !allowedHeaders || !allowsRequestMethod(request)) return false;

  headers['Access-Control-Allow-Origin'] = origin;
  headers['Access-Control-Allow-Methods'] = ALLOWED_METHODS.join(',');
  headers['Access-Control-Allow-Headers'] = allowedHeaders.join(',');
  headers['Access-Control-Allow-Credentials'] = 'true';
  appendVary(headers, 'Origin');
  return true;
}

function preflightResponse(request: Request, policy: CorsPolicy): Response {
  const headers: Record<string, string> = {
    'Access-Control-Max-Age': MAX_AGE_SECONDS,
  };
  const allowed = applyCorsHeaders(headers, request, policy);
  appendVary(headers, 'Access-Control-Request-Method');
  appendVary(headers, 'Access-Control-Request-Headers');
  appendVary(headers, 'Access-Control-Request-Private-Network');
  if (allowed && wantsPrivateNetwork(request)) {
    headers['Access-Control-Allow-Private-Network'] = 'true';
  }
  return new Response(null, { status: 204, headers });
}

export function createCorsMiddleware(policy = parseCorsOrigins()) {
  return new Elysia({ name: 'cors' })
    .onRequest(function corsOnRequest({ request }) {
      if (request.method === 'OPTIONS') return preflightResponse(request, policy);
    })
    .onAfterHandle({ as: 'global' }, function corsOnAfterHandle({ request, set }) {
      applyCorsHeaders(set.headers, request, policy);
    })
    .onError({ as: 'global' }, function corsOnError({ request, set }) {
      applyCorsHeaders(set.headers, request, policy);
    });
}

export function createPrivateNetworkPreflightMiddleware(policy = parseCorsOrigins()) {
  return new Elysia({ name: 'private-network-preflight' }).onRequest(function corsOnRequest2({ request }) {
    if (request.method === 'OPTIONS' && wantsPrivateNetwork(request)) {
      return preflightResponse(request, policy);
    }
  });
}
