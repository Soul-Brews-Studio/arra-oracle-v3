import { afterAll, describe, expect, test } from 'bun:test';
import { context, trace, SpanStatusCode } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { BasicTracerProvider, InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace-base';
import { createTelemetry, otelConfig, span, watchEventLoop } from '../../src/telemetry/otel.ts';

describe('telemetry switch', () => {
  test('off unless ORACLE_OTEL=1, with an OTLP endpoint that defaults to local', () => {
    expect(otelConfig({}).enabled).toBe(false);
    expect(otelConfig({}).endpoint).toBe('http://127.0.0.1:4318/v1/traces');
    expect(otelConfig({ ORACLE_OTEL: '1', OTEL_EXPORTER_OTLP_ENDPOINT: 'http://h:4318/' }).endpoint).toBe('http://h:4318/v1/traces');
    expect(otelConfig({ OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: 'http://t/x' }).endpoint).toBe('http://t/x');
  });

  test('off is an empty plugin that does not load the SDK', () => {
    expect((createTelemetry({}) as unknown as { config: { name?: string } }).config.name).toBe('telemetry-off');
  });

  test('span() with no SDK registered just runs the function', async () => {
    expect(span('x', () => 41 + 1)).toBe(42);
    expect(await span('y', async () => 'ok')).toBe('ok');
  });
});

describe('span() with an SDK registered', () => {
  const exporter = new InMemorySpanExporter();
  const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] });
  trace.setGlobalTracerProvider(provider);
  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable()); // what the NodeSDK sets up
  afterAll(() => { trace.disable(); context.disable(); });

  test('records one span per call, nested under the active one, ended once', async () => {
    exporter.reset();
    await span('outer', async () => { span('inner', () => 1, { docs: 3 }); });
    const done = exporter.getFinishedSpans();
    expect(done.map((s) => s.name).sort()).toEqual(['inner', 'outer']);
    const outer = done.find((s) => s.name === 'outer')!, inner = done.find((s) => s.name === 'inner')!;
    expect(inner.parentSpanContext?.spanId).toBe(outer.spanContext().spanId);
    expect(inner.attributes.docs).toBe(3);
  });

  test('a throw or a rejection marks the span as an error and still ends it', async () => {
    exporter.reset();
    expect(() => span('sync-fail', () => { throw new Error('boom'); })).toThrow('boom');
    await expect(span('async-fail', async () => { throw new Error('late'); })).rejects.toThrow('late');
    const done = exporter.getFinishedSpans();
    expect(done.map((s) => s.name).sort()).toEqual(['async-fail', 'sync-fail']);
    for (const s of done) expect(s.status.code).toBe(SpanStatusCode.ERROR);
  });

  test('a stall of the server thread becomes one eventLoop.blocked span of about its length', async () => {
    exporter.reset();
    const stop = watchEventLoop(100, 20);
    await new Promise((resolve) => setTimeout(resolve, 60));
    Bun.sleepSync(300); // a synchronous scan, as far as the event loop can tell
    await new Promise((resolve) => setTimeout(resolve, 60));
    stop();
    const blocked = exporter.getFinishedSpans().filter((s) => s.name === 'eventLoop.blocked');
    expect(blocked.length).toBe(1);
    expect(Number(blocked[0].attributes['block.ms'])).toBeGreaterThanOrEqual(250);
  });
});
