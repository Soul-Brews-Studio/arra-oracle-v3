/**
 * Rate limit for /mcp (#3157): serving plugin tools makes a token holder able to run plugin code, so a runaway client is capped.
 * Counts POSTs (every JSON-RPC message is one), per bearer token, after the token was verified (so a flood of wrong tokens opens no
 * bucket). Same counter as the API middleware (src/middleware/rate-limiter.ts). ARRA_MCP_RATE_LIMIT_PER_MIN: default 300, 0 = off;
 * ORACLE_DISABLE_MIDDLEWARE=rate-limiter switches it off with the rest.
 */
import { createHash } from 'node:crypto';
import { createRateLimitCheck, type RateLimitRule } from '../middleware/rate-limiter.ts';
import { middlewareEnabled } from '../middleware/switches.ts';

export const MCP_RATE_LIMIT_ENV = 'ARRA_MCP_RATE_LIMIT_PER_MIN';
export const MCP_RATE_LIMIT_DEFAULT = 300;
type Env = Record<string, string | undefined>;

export function mcpRateLimitRules(env: Env = process.env): RateLimitRule[] {
  const raw = env[MCP_RATE_LIMIT_ENV]?.trim();
  const limit = raw === undefined || raw === '' ? MCP_RATE_LIMIT_DEFAULT : Number(raw);
  if (!Number.isFinite(limit) || limit <= 0 || !middlewareEnabled('rate-limiter', env)) return [];
  return [{ path: '/mcp', limit: Math.floor(limit), windowMs: 60_000, methods: ['POST'] }];
}

/** `undefined` = go on; a Response = 429 (a JSON-RPC error body, Retry-After and RateLimit-* headers). */
export function createMcpRateLimit(env: Env = process.env, now?: () => number): (request: Request, token: string) => Response | undefined {
  const check = createRateLimitCheck({ rules: mcpRateLimitRules(env), now });
  return (request, token) => {
    const verdict = check(request, createHash('sha256').update(token).digest('hex').slice(0, 16));
    if (!verdict?.limited) return undefined;
    return Response.json({ jsonrpc: '2.0', error: { code: -32000, message: `Rate limit exceeded: ${verdict.rule.limit} requests per minute per token. Retry in ${verdict.retryAfterSeconds}s.` }, id: null }, {
      status: 429,
      headers: { 'Retry-After': String(verdict.retryAfterSeconds), 'RateLimit-Limit': String(verdict.rule.limit), 'RateLimit-Remaining': '0', 'RateLimit-Reset': String(verdict.retryAfterSeconds) },
    });
  };
}
