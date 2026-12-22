import { Elysia } from 'elysia';
import { API_VERSION, apiRequestPath } from './api-version.ts';
import { apiErrorResponse } from './errors.ts';

export type RateLimitRule = {
  path: string | RegExp;
  limit: number;
  windowMs: number;
  methods?: string[];
};

export type RateLimitOptions = {
  rules?: RateLimitRule[];
  now?: () => number;
  key?: (request: Request) => string;
};

type Bucket = { count: number; resetAt: number };
type HeaderSetter = { status?: number | string; headers: Record<string, string | number> };

export const DEFAULT_RATE_LIMIT_RULES: RateLimitRule[] = [
  { path: '/api/search', limit: 30, windowMs: 60_000 },
  { path: '/api/learn', limit: 10, windowMs: 60_000 },
];

function methodAllowed(rule: RateLimitRule, method: string): boolean {
  return !rule.methods || rule.methods.map((m) => m.toUpperCase()).includes(method.toUpperCase());
}

function pathMatches(rule: RateLimitRule, pathname: string): boolean {
  return typeof rule.path === 'string' ? pathname === rule.path : rule.path.test(pathname);
}

// A tier's own tool saves a note too (#3432): it counts as POST /api/learn, one bucket for every verb.
const TIER_TOOL_PATH = /^\/api\/tiers\/tool\/[^/]+$/;

function canonicalApiPath(pathname: string): string {
  const path = unversionedApiPath(pathname);
  return TIER_TOOL_PATH.test(path) ? '/api/learn' : path;
}

function unversionedApiPath(pathname: string): string {
  const versionedRoot = `/api/${API_VERSION}`;
  if (pathname === versionedRoot) return '/api';
  return pathname.startsWith(`${versionedRoot}/`) ? `/api${pathname.slice(versionedRoot.length)}` : pathname;
}

export function matchingRateLimitRule(request: Request, rules = DEFAULT_RATE_LIMIT_RULES): RateLimitRule | undefined {
  const pathname = canonicalApiPath(apiRequestPath(request));
  return rules.find((rule) => methodAllowed(rule, request.method) && pathMatches(rule, pathname));
}

export function clientRateLimitKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const clientIp = request.headers.get('cf-connecting-ip')?.trim() || forwarded || 'local';
  return `${request.method.toUpperCase()} ${canonicalApiPath(apiRequestPath(request))} ${clientIp}`;
}

function secondsUntil(resetAt: number, now: number): number {
  return Math.max(0, Math.ceil((resetAt - now) / 1000));
}

function setHeaders(set: HeaderSetter, rule: RateLimitRule, bucket: Bucket, now: number) {
  set.headers['RateLimit-Limit'] = rule.limit;
  set.headers['RateLimit-Remaining'] = Math.max(0, rule.limit - bucket.count);
  set.headers['RateLimit-Reset'] = secondsUntil(bucket.resetAt, now);
}

export type RateLimitVerdict = { rule: RateLimitRule; bucket: Bucket; at: number; limited: boolean; retryAfterSeconds: number };

/** The counting the middleware does, usable where the key is only known later (remote MCP keys on the verified token, #3157). */
export function createRateLimitCheck(options: RateLimitOptions = {}) {
  const rules = options.rules ?? DEFAULT_RATE_LIMIT_RULES;
  const now = options.now ?? Date.now;
  const keyFor = options.key ?? clientRateLimitKey;
  const buckets = new Map<string, Bucket>();

  return function check(request: Request, key = keyFor(request)): RateLimitVerdict | undefined {
    const rule = matchingRateLimitRule(request, rules);
    if (!rule) return undefined;
    const at = now();
    const current = buckets.get(key);
    const bucket = !current || current.resetAt <= at ? { count: 0, resetAt: at + rule.windowMs } : current;
    bucket.count += 1;
    buckets.set(key, bucket);
    return { rule, bucket, at, limited: bucket.count > rule.limit, retryAfterSeconds: secondsUntil(bucket.resetAt, at) };
  };
}

export function createRateLimiterMiddleware(options: RateLimitOptions = {}) {
  const check = createRateLimitCheck(options);

  return new Elysia({ name: 'rate-limiter' }).onBeforeHandle({ as: 'global' }, function rateLimiterOnBeforeHandle({ request, set }) {
    const verdict = check(request);
    if (!verdict) return;
    setHeaders(set, verdict.rule, verdict.bucket, verdict.at);
    if (!verdict.limited) return;
    set.status = 429;
    set.headers['Retry-After'] = verdict.retryAfterSeconds;
    return apiErrorResponse('rate_limit_exceeded', 429, {
      limit: verdict.rule.limit,
      windowMs: verdict.rule.windowMs,
      retryAfterSeconds: verdict.retryAfterSeconds,
    });
  });
}
