/**
 * #3121 done-when 4: is embed() over a loopback HTTP hop (an embedder plugin) within 10% of the in-process call at p95?
 *
 *   bun benchmarks/embed-http-vs-inprocess.ts [--texts 200] [--warmup 10] [--out file.json]
 *   bun benchmarks/embed-http-vs-inprocess.ts --upstream http://127.0.0.1:<port> --model <name> [...]
 *
 * Pair 1, transport: the fake embedder called in-process, against arra's RemoteHttpEmbeddings calling the same fake
 * embedder in a child process on 127.0.0.1 (benchmarks/embed-hop-server.ts). The difference is the HTTP hop alone.
 * Pair 2, with --upstream: arra's OllamaEmbeddings calling an Ollama-shaped service directly (the core path), against
 * RemoteHttpEmbeddings -> loopback plugin server -> OllamaEmbeddings -> the same service (the plugin path).
 * One short text per call, the two paths alternating on every text, warm-up calls not counted. Writes nothing but
 * the JSON report; the upstream service only answers embed requests.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { RemoteHttpEmbeddings } from '@/vector/embedding-backends.ts';
import type { EmbeddingProvider } from '@/vector/types.ts';
import { hopVerdict, inProcessFirst, parseHopArgs, shortTexts, summarize, type HopVerdict, type LatencySummary } from './embed-hop-metrics.ts';
import { hopProvider } from './embed-hop-server.ts';

type PairResult = { name: string; inProcess: LatencySummary; http: LatencySummary; verdict: HopVerdict; dimensions: number };

async function startChild(upstream?: string, model?: string): Promise<{ url: string; stop: () => void }> {
  const args = ['bun', new URL('./embed-hop-server.ts', import.meta.url).pathname];
  if (upstream) args.push('--upstream', upstream, '--model', model ?? '');
  const child = Bun.spawn(args, { stdout: 'pipe', stderr: 'inherit' });
  const reader = child.stdout.getReader();
  let text = '';
  while (!/PORT \d+/.test(text)) {
    const { value, done } = await reader.read();
    if (done) throw new Error('embed-hop-server exited before printing its port');
    text += new TextDecoder().decode(value);
  }
  return { url: `http://127.0.0.1:${text.match(/PORT (\d+)/)![1]}/embed`, stop: () => child.kill() };
}

async function timed(provider: EmbeddingProvider, text: string): Promise<{ ms: number; dims: number }> {
  const t = Bun.nanoseconds();
  const [vector] = await provider.embed([text], 'query');
  return { ms: (Bun.nanoseconds() - t) / 1e6, dims: vector?.length ?? 0 };
}

export async function runPair(name: string, inProcess: EmbeddingProvider, http: EmbeddingProvider, texts: string[], warmup: number): Promise<PairResult> {
  for (let i = 0; i < warmup; i += 1) { await inProcess.embed([`warm-up ${i}`], 'query'); await http.embed([`warm-up ${i}`], 'query'); }
  const a: number[] = [];
  const b: number[] = [];
  let dimensions = 0;
  for (const [i, text] of texts.entries()) {
    const order = inProcessFirst(i) ? [inProcess, http] : [http, inProcess];
    for (const provider of order) {
      const r = await timed(provider, text);
      if (r.dims === 0) throw new Error(`${name}: ${provider.name} returned no vector for text ${i + 1}`);
      dimensions = r.dims;
      (provider === inProcess ? a : b).push(r.ms);
    }
  }
  const [sa, sb] = [summarize(a), summarize(b)];
  return { name, inProcess: sa, http: sb, verdict: hopVerdict(sa, sb), dimensions };
}

const f = (v: number) => v.toFixed(2);
export function report(results: PairResult[]): string {
  return results.flatMap((r) => [
    `${r.name} (dim ${r.dimensions}, ${r.inProcess.calls} calls per path)`,
    `  in-process  p50 ${f(r.inProcess.p50Ms)} ms  p95 ${f(r.inProcess.p95Ms)} ms  mean ${f(r.inProcess.meanMs)} ms`,
    `  http hop    p50 ${f(r.http.p50Ms)} ms  p95 ${f(r.http.p95Ms)} ms  mean ${f(r.http.meanMs)} ms`,
    `  added       p50 ${f(r.verdict.p50AddedMs)} ms (${r.verdict.p50Pct.toFixed(1)}%)  p95 ${f(r.verdict.p95AddedMs)} ms (${r.verdict.p95Pct.toFixed(1)}%)  p95 within 10%: ${r.verdict.p95Within10Pct ? 'yes' : 'no'}`,
  ]).join('\n');
}

async function main() {
  const o = parseHopArgs(Bun.argv.slice(2));
  const texts = shortTexts(o.texts);
  const results: PairResult[] = [];
  const fake = await startChild();
  try {
    results.push(await runPair('transport (fake embedder)', hopProvider(), new RemoteHttpEmbeddings({ url: fake.url, retryDelayMs: 0 }), texts, o.warmup));
  } finally { fake.stop(); }
  if (o.upstream) {
    const proxy = await startChild(o.upstream, o.model);
    try {
      results.push(await runPair(`model ${o.model}`, hopProvider(o.upstream, o.model), new RemoteHttpEmbeddings({ url: proxy.url, retryDelayMs: 0 }), texts, o.warmup));
    } finally { proxy.stop(); }
  }
  console.log(report(results));
  mkdirSync(dirname(o.out), { recursive: true });
  writeFileSync(o.out, JSON.stringify({
    schema: 'arra.embed-http-vs-inprocess.v1', generatedAt: new Date().toISOString(),
    texts: o.texts, warmup: o.warmup, model: o.model ?? null, bun: Bun.version, results,
  }, null, 2));
  console.log(`wrote ${o.out}`);
}

if (import.meta.main) await main();
