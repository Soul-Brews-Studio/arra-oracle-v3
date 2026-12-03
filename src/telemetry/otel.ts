// OpenTelemetry for the whole app, off unless ORACLE_OTEL=1. With it on, @elysia/opentelemetry makes one span
// per request and one per lifecycle hook, named by the hook's function name, and exports them over OTLP/HTTP
// (default http://127.0.0.1:4318/v1/traces: Jaeger, Tempo, or `bun scripts/otel-sink.ts`).
//
// Hook spans cannot see what blocks the event loop from outside a request (a background sweep, a full-table
// scan), and bun:sqlite has no auto-instrumentation, so slow work is also wrapped in `span()` below.
// `span()` uses the plain OpenTelemetry API: a no-op when no SDK is registered, so it costs nothing when off.
// Not the plugin's `record()`: it ends its span twice in 1.4.7+ (elysiajs/opentelemetry#88, open).
import { Elysia } from 'elysia';
import { trace, SpanStatusCode, type Attributes, type Span } from '@opentelemetry/api';

type Env = Record<string, string | undefined>;

export function otelConfig(env: Env = process.env) {
  return {
    enabled: env.ORACLE_OTEL === '1',
    endpoint: env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT
      ?? (env.OTEL_EXPORTER_OTLP_ENDPOINT ? `${env.OTEL_EXPORTER_OTLP_ENDPOINT.replace(/\/$/, '')}/v1/traces` : 'http://127.0.0.1:4318/v1/traces'),
    serviceName: env.OTEL_SERVICE_NAME ?? 'arra-oracle',
  };
}

/** The Elysia plugin when ORACLE_OTEL=1, else an empty plugin. Must be the first `.use()` so it wraps every hook. */
// Loaded with require() only when on: the SDK is heavy and createApp is synchronous.
export function createTelemetry(env: Env = process.env): Elysia<any> {
  const config = otelConfig(env);
  if (!config.enabled) return new Elysia({ name: 'telemetry-off' });
  const { opentelemetry } = require('@elysia/opentelemetry') as typeof import('@elysia/opentelemetry');
  const { BatchSpanProcessor } = require('@opentelemetry/sdk-trace-base') as typeof import('@opentelemetry/sdk-trace-base');
  const { OTLPTraceExporter } = require('@opentelemetry/exporter-trace-otlp-http') as typeof import('@opentelemetry/exporter-trace-otlp-http');
  console.log(`Telemetry: OpenTelemetry on, service ${config.serviceName}, OTLP ${config.endpoint}`);
  watchEventLoop(Number(env.ORACLE_OTEL_LOOP_BLOCK_MS ?? 100));
  return opentelemetry({
    serviceName: config.serviceName,
    spanProcessors: [new BatchSpanProcessor(new OTLPTraceExporter({ url: config.endpoint }))],
  }) as unknown as Elysia<any>;
}

const tracer = () => trace.getTracer('arra-oracle');

/** Time `fn` as a child span of whatever span is active (the request, or none for background work). */
export function span<T>(name: string, fn: (span: Span) => T, attributes?: Attributes): T {
  return tracer().startActiveSpan(name, { attributes }, (s) => {
    const fail = (error: unknown) => {
      s.recordException(error as Error);
      s.setStatus({ code: SpanStatusCode.ERROR, message: String(error) });
    };
    let result: T;
    try {
      result = fn(s);
    } catch (error) {
      fail(error);
      s.end();
      throw error;
    }
    if (result instanceof Promise) {
      return result.then(
        (value) => { s.end(); return value; },
        (error) => { fail(error); s.end(); throw error; },
      ) as T;
    }
    s.end();
    return result;
  });
}

/**
 * One `eventLoop.blocked` span for every stall of the server thread longer than `thresholdMs`, placed where
 * the stall happened. A request span shows a slow request; this shows the synchronous work that made every
 * request slow at once (a full-table scan in a job, a sync file walk), which no request span contains.
 * Timers cannot fire during a stall, so the stall is measured as how late a 50 ms tick arrives.
 */
let loopWatch: ReturnType<typeof setInterval> | undefined;
export function watchEventLoop(thresholdMs = 100, tickMs = 50): () => void {
  if (loopWatch) clearInterval(loopWatch);
  let expected = performance.now() + tickMs;
  loopWatch = setInterval(() => {
    const now = performance.now(), late = now - expected;
    expected = now + tickMs;
    if (late < thresholdMs) return;
    const end = Date.now();
    tracer().startSpan('eventLoop.blocked', { startTime: end - late, attributes: { 'block.ms': Math.round(late) } }).end(end);
  }, tickMs);
  loopWatch.unref?.();
  return () => { clearInterval(loopWatch); loopWatch = undefined; };
}
