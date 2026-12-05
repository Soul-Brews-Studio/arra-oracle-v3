#!/usr/bin/env bun
// A tiny OTLP/HTTP (JSON) trace receiver: run the server with ORACLE_OTEL=1 and see every span without Jaeger.
// Prints one line per span, slowest kept on top of a running table, and can save everything as JSON lines.
//   bun scripts/otel-sink.ts [--port 4318] [--jsonl spans.jsonl] [--min-ms 0]
// Read-only; listens on 127.0.0.1 only.
import { appendFileSync } from 'node:fs';

const args = process.argv.slice(2);
const opt = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const PORT = Number(opt('--port') ?? 4318), JSONL = opt('--jsonl'), MIN = Number(opt('--min-ms') ?? 0);

type OtlpSpan = { traceId: string; spanId: string; parentSpanId?: string; name: string; startTimeUnixNano: string; endTimeUnixNano: string;
  attributes?: Array<{ key: string; value: Record<string, unknown> }> };
type Body = { resourceSpans?: Array<{ scopeSpans?: Array<{ spans?: OtlpSpan[] }> }> };

const byName = new Map<string, { n: number; total: number; max: number }>();
let received = 0;

function attr(s: OtlpSpan, key: string): string | undefined {
  const v = s.attributes?.find((a) => a.key === key)?.value;
  return v ? String(Object.values(v)[0]) : undefined;
}

Bun.serve({
  hostname: '127.0.0.1',
  port: PORT,
  async fetch(req) {
    if (req.method !== 'POST' || !new URL(req.url).pathname.endsWith('/v1/traces')) return new Response('POST /v1/traces', { status: 404 });
    if (!(req.headers.get('content-type') ?? '').includes('json')) return new Response('JSON only (use the otlp-http exporter)', { status: 415 });
    const body = (await req.json()) as Body;
    for (const rs of body.resourceSpans ?? []) for (const ss of rs.scopeSpans ?? []) for (const s of ss.spans ?? []) {
      received++;
      const ms = (Number(BigInt(s.endTimeUnixNano) - BigInt(s.startTimeUnixNano)) / 1e6);
      const agg = byName.get(s.name) ?? { n: 0, total: 0, max: 0 };
      agg.n++; agg.total += ms; agg.max = Math.max(agg.max, ms); byName.set(s.name, agg);
      if (JSONL) appendFileSync(JSONL, JSON.stringify({ ...s, ms }) + '\n');
      if (ms >= MIN) console.log(`${ms.toFixed(2).padStart(10)} ms  ${s.parentSpanId ? '  ' : ''}${s.name}${attr(s, 'url.path') ? ` ${attr(s, 'url.path')}` : ''}`);
    }
    return Response.json({});
  },
});
console.log(`otel-sink: http://127.0.0.1:${PORT}/v1/traces${JSONL ? ` -> ${JSONL}` : ''}`);

process.on('SIGINT', () => {
  console.log(`\n${received} spans\n| span | n | avg ms | max ms |\n|---|---:|---:|---:|`);
  for (const [name, a] of [...byName].sort((x, y) => y[1].total - x[1].total).slice(0, 40))
    console.log(`| ${name} | ${a.n} | ${(a.total / a.n).toFixed(2)} | ${a.max.toFixed(2)} |`);
  process.exit(0);
});
