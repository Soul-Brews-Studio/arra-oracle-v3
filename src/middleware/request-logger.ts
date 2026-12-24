import { Elysia } from 'elysia';
import { formatRequestLog, startupRequestLogFormat, type RequestLogFormat } from './logger.ts';
import { SANDBOX_LABEL_HEADER, sandboxLabel } from '../runtime/sandbox-label.ts';
import { requestIdFor } from './correlation.ts';
import { CALLER_HEADER, callerLabel, isSecretHeader, pathForLog, withoutQuery } from '../util/log-text.ts';

export type StructuredRequestLogEntry = {
  event: 'http_request';
  method: string;
  path: string;
  status: number;
  durationMs: number;
  timestamp: string;
  correlationId: string;
  headers: Record<string, string>;
  sandbox: string;
  caller?: string;
};

type RequestMeta = {
  startedAt: number;
  correlationId: string;
  headers: Record<string, string>;
  sandbox: string;
};
type LogSink = (entry: StructuredRequestLogEntry) => void;

type RequestLoggingOptions = {
  log?: LogSink;
  logFormat?: RequestLogFormat;
  now?: () => number;
  timestamp?: () => string;
};

function nowMs(): number {
  return performance.now();
}

function isoTimestamp(): string {
  return new Date().toISOString();
}

function requestPath(request: Request): string {
  try {
    return pathForLog(new URL(request.url).pathname);
  } catch {
    return '(unreadable)';
  }
}

const REDACTED = '[REDACTED]';

function redactHeaders(headers: Headers): Record<string, string> {
  const redacted: Record<string, string> = {};
  headers.forEach((value, key) => {
    const normalized = key.toLowerCase();
    if (normalized === CALLER_HEADER) redacted[normalized] = callerLabel(headers)!;
    else redacted[normalized] = isSecretHeader(normalized) ? REDACTED : /^(https?:\/)?\//i.test(value) ? withoutQuery(value) : value;
  });
  return redacted;
}

function requestCorrelationId(request: Request): string {
  return requestIdFor(request);
}

function responseStatus(response: unknown, setStatus: unknown): number {
  if (response instanceof Response) return response.status;
  if (typeof setStatus === 'number') return setStatus;
  return 200;
}

function roundedDurationMs(startedAt: number, endedAt: number): number {
  return Math.max(0, Math.round((endedAt - startedAt) * 100) / 100);
}

export function createRequestLoggingMiddleware(options: RequestLoggingOptions = {}) {
  const meta = new WeakMap<Request, RequestMeta>();
  const now = options.now ?? nowMs;
  const timestamp = options.timestamp ?? isoTimestamp;
  const format = options.logFormat ?? startupRequestLogFormat();
  const log = options.log ?? ((entry: StructuredRequestLogEntry) => console.log(formatRequestLog(entry, format)));

  return new Elysia({ name: 'structured-request-logger' })
    .onRequest(function requestLoggerOnRequest({ request, set }) {
      const correlationId = requestCorrelationId(request);
      const sandbox = sandboxLabel();
      meta.set(request, { startedAt: now(), correlationId, headers: redactHeaders(request.headers), sandbox });
      // The log line above is written when a request ENDS, so a request that blocks the single
      // thread for minutes never shows up while it blocks. ORACLE_LOG_REQUEST_START=1 names it.
      if (process.env.ORACLE_LOG_REQUEST_START === '1') {
        console.log(`→ ${request.method} ${requestPath(request)} [${correlationId}] ${request.headers.get('x-oracle-tenant') ?? ''}`);
      }
      set.headers['x-correlation-id'] = correlationId;
      set.headers[SANDBOX_LABEL_HEADER] = sandbox;
    })
    .onAfterResponse({ as: 'global' }, function requestLoggerOnAfterResponse({ request, responseValue, set }) {
      const endedAt = now();
      const requestMeta = meta.get(request);
      const startedAt = requestMeta?.startedAt ?? endedAt;
      set.headers[SANDBOX_LABEL_HEADER] = requestMeta?.sandbox ?? sandboxLabel();
      log({
        event: 'http_request',
        method: request.method,
        path: requestPath(request),
        status: responseStatus(responseValue, set.status),
        durationMs: roundedDurationMs(startedAt, endedAt),
        timestamp: timestamp(),
        correlationId: requestMeta?.correlationId ?? requestCorrelationId(request),
        headers: requestMeta?.headers ?? redactHeaders(request.headers),
        sandbox: requestMeta?.sandbox ?? sandboxLabel(),
        ...(callerLabel(request.headers) && { caller: callerLabel(request.headers) }), // a switched-off plugin's 404 is core's line
      });
      meta.delete(request);
    });
}
