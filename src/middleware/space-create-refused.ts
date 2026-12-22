/**
 * A write the space-create gate refuses (src/middleware/space-create.ts, #3388) leaves a trace and is bounded.
 *
 * The gate answers in the fetch layer, before the app's request logger and rate limiter, so without this a client that
 * starts failing after a deploy, or a caller guessing space ids, would leave nothing in the log and could ask without end.
 *
 *   - One log line per refusal: method, path, the space id, the status and the reason. Never the body, never a header.
 *   - A cap per caller: REFUSED_WRITES_PER_MINUTE refusals a minute, then 429 with Retry-After until the minute ends.
 *     The caller is the socket address the server stamped (PEER_IP_HEADER), never a header a client can set, so the
 *     cap cannot be reset by a forged X-Forwarded-For. Callers behind one proxy share one cap; only refusals count,
 *     so a write that is let on is never slowed by it.
 */
import { PEER_IP_HEADER } from '../arra/net.ts';
import { apiErrorResponse } from './errors.ts';
import { startupRequestLogFormat } from './logger.ts';
import { createRateLimitCheck } from './rate-limiter.ts';

export const REFUSED_WRITES_PER_MINUTE = 60;
const WINDOW_MS = 60_000;
const MAX_TEXT = 200;

export type RefusedWrite = { event: 'space_create_refused'; method: string; path: string; space: string; status: 403 | 429; reason: string; timestamp: string };
export type RefusedWriteOptions = { limit?: number; now?: () => number; log?: (entry: RefusedWrite) => void };

/** Printable and short: the path and the space id come from the caller. */
const plain = (text: string): string => text.replace(/[^\x20-\x7e]/g, '?').slice(0, MAX_TEXT);
const pathOf = (request: Request): string => { try { return new URL(request.url).pathname; } catch { return ''; } };

function write(entry: RefusedWrite): void {
  if (startupRequestLogFormat() === 'json') return console.warn(JSON.stringify(entry));
  console.warn(`${entry.timestamp} ${entry.method} ${entry.path} ${entry.status} space-create refused [space ${entry.space}] ${entry.reason}`);
}

/**
 * Returns `(request, space, reason, forbidden)`: logs the refusal and answers `forbidden()` (the gate's 403), or a 429
 * carrying the same headers once this caller is over the cap.
 */
export function createRefusedWrite(options: RefusedWriteOptions = {}) {
  const limit = options.limit ?? REFUSED_WRITES_PER_MINUTE;
  const now = options.now ?? Date.now;
  const log = options.log ?? write;
  const check = createRateLimitCheck({
    rules: [{ path: /^/, limit, windowMs: WINDOW_MS }],
    now,
    key: (request) => `space-create ${request.headers.get(PEER_IP_HEADER)?.trim() || 'local'}`,
  });
  return function refusedWrite(request: Request, space: string, reason: string, forbidden: () => Response): Response {
    const verdict = check(request);
    const limited = !!verdict?.limited;
    const refusal = forbidden();
    log({ event: 'space_create_refused', method: plain(request.method), path: plain(pathOf(request)), space: plain(space), status: limited ? 429 : 403, reason: plain(reason), timestamp: new Date(now()).toISOString() });
    if (!limited || !verdict) return refusal;
    const headers = new Headers(refusal.headers);
    headers.set('Retry-After', String(verdict.retryAfterSeconds));
    return Response.json(apiErrorResponse('rate_limit_exceeded', 429, { limit, windowMs: WINDOW_MS, retryAfterSeconds: verdict.retryAfterSeconds }), { status: 429, headers });
  };
}

/** The server's own counter. */
export const refusedWrite = createRefusedWrite();
