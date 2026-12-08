/**
 * Compare embedding services that speak the embedder contract (docs/design/embedder-contract.md).
 *
 *   bun benchmarks/embedder-compare.ts ollama=http://127.0.0.1:47790/api/plugins/arra-embed-ollama/server \
 *       chippy=http://127.0.0.1:47902 [--n 1000] [--queries 100] [--seed 42] [--db <oracle.db>] [--out <file.json>]
 *
 * Each `name=url` is a contract base URL (POST <url>/embed, GET <url>/health, GET <url>/info). Per service it measures
 * reachability and /info, single-query latency (30 calls), passage throughput (batches of 32) and retrieval quality on
 * the real memory: N documents sampled read-only from oracle_fts_content with a fixed seed, the first part of each as
 * the passage, a different part of the same document as the query (recall@1, recall@10, MRR by cosine), then the
 * average top-10 overlap of every pair. Prints a table and writes every number and the exact sample to a JSON file.
 * Nothing is written to the database.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { cosine, meanReciprocalRank, overlapAtK, percentile, rankOf, recallAtK, topK } from './embedder-metrics.ts';
import { defaultDbPath, sampleDocuments } from './embedder-sample.ts';

const BATCH = 32;
const LATENCY_CALLS = 30;
const TIMEOUT_MS = 300_000;
const SHORT_QUERIES = [
  'how do I restart the server', 'why is search slow', 'who owns the vault', 'หน่วยความจำของ oracle', 'release notes',
  'embedding model dimensions', 'what changed yesterday', 'ตั้งค่า plugin ยังไง', 'worktree cleanup', 'forum thread status',
  'tailscale address', 'kanban board', 'how are chunks indexed', 'วิธี deploy', 'schema migration', 'bun test failing',
  'what is a trace', 'handoff notes', 'fts5 fallback', 'ปัญหาของ index', 'retry after 503', 'database path', 'daily recap',
  'which port is the studio on', 'learn from the session', 'ภาพรวมของระบบ', 'vector collection config', 'merge conflict',
  'api key location', 'where are the logs',
];

type Service = { name: string; url: string };
type Options = { services: Service[]; n: number; queries: number; seed: number; db: string; out: string };
type Result = {
  name: string; url: string; reachable: boolean; error?: string; model?: string; dimensions?: number; info?: unknown;
  latency?: { calls: number; warmupMs: number; p50Ms: number; p95Ms: number; minMs: number; maxMs: number };
  throughput?: { texts: number; batchSize: number; seconds: number; textsPerSecond: number };
  failed?: { passages: string[]; queries: string[] };
  quality?: { queries: number; passages: number; recallAt1: number; recallAt10: number; mrr: number; ranks: number[]; top10: string[][] };
};

export function parseArgs(argv: string[], env: Record<string, string | undefined> = process.env): Options {
  const flags = new Map<string, string>();
  const services: Service[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i].startsWith('--')) { flags.set(argv[i].slice(2), argv[i + 1] ?? ''); i += 1; continue; }
    const at = argv[i].indexOf('=');
    if (at < 1) throw new Error(`expected name=url, got: ${argv[i]}`);
    services.push({ name: argv[i].slice(0, at), url: argv[i].slice(at + 1).replace(/\/+$/, '') });
  }
  if (services.length === 0) throw new Error('usage: embedder-compare.ts name=url [name=url ...] [--n 1000] [--queries 100] [--seed 42] [--db path] [--out file.json]');
  const int = (key: string, fallback: number) => {
    const value = flags.has(key) ? Number(flags.get(key)) : fallback;
    if (!Number.isInteger(value) || value < 1) throw new Error(`--${key} must be a positive integer`);
    return value;
  };
  const n = int('n', 1000);
  return { services, n, queries: Math.min(int('queries', 100), n), seed: int('seed', 42), db: flags.get('db') ?? (env.ORACLE_DB_PATH || defaultDbPath()), out: flags.get('out') ?? 'benchmarks/out/embedder-compare.json' };
}

async function request(url: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const body = await res.json().catch(() => ({})) as { error?: string };
  if (!res.ok) throw new Error(`${url} answered ${res.status}${body.error ? `: ${body.error}` : ''}`);
  return body;
}

async function embed(service: Service, texts: string[], type: 'query' | 'passage'): Promise<{ vectors: Float32Array[]; model: string }> {
  const body = await request(`${service.url}/embed`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ texts, input: texts, type }),
  }) as { embeddings?: number[][]; model?: string };
  if (!Array.isArray(body.embeddings) || body.embeddings.length !== texts.length) throw new Error(`${service.name}: ${texts.length} texts did not give ${texts.length} vectors`);
  return { vectors: body.embeddings.map((v) => Float32Array.from(v)), model: body.model ?? '' };
}

/**
 * Embed in batches of 32. A batch the service refuses is retried text by text; a text it still refuses is not hidden:
 * its slot is null and its index is returned, so the result says how many texts the service could not embed.
 */
async function embedBatched(service: Service, texts: string[], type: 'query' | 'passage'): Promise<{ vectors: Array<Float32Array | null>; failed: number[] }> {
  const vectors: Array<Float32Array | null> = [];
  const failed: number[] = [];
  for (let i = 0; i < texts.length; i += BATCH) {
    const batch = texts.slice(i, i + BATCH);
    try { vectors.push(...(await embed(service, batch, type)).vectors); continue; } catch { /* retry one by one */ }
    for (const [j, text] of batch.entries()) {
      try { vectors.push((await embed(service, [text], type)).vectors[0]); } catch { vectors.push(null); failed.push(i + j); }
    }
  }
  return { vectors, failed };
}

const ms = (since: number) => (Bun.nanoseconds() - since) / 1e6;

export async function measure(service: Service, passages: string[], queries: string[], ids: string[]): Promise<Result> {
  const result: Result = { ...service, reachable: false };
  try {
    await request(`${service.url}/health`);
    result.reachable = true;
    const info = await request(`${service.url}/info`).catch(() => undefined) as { models?: Array<{ name: string; dimensions: number }> } | undefined;
    result.info = info;
    result.model = info?.models?.[0]?.name;
    result.dimensions = info?.models?.[0]?.dimensions;

    const start0 = Bun.nanoseconds();
    await embed(service, [SHORT_QUERIES[0]], 'query');
    const warmupMs = ms(start0);
    const times: number[] = [];
    for (const text of SHORT_QUERIES.slice(0, LATENCY_CALLS)) {
      const t = Bun.nanoseconds();
      await embed(service, [text], 'query');
      times.push(ms(t));
    }
    result.latency = { calls: times.length, warmupMs, p50Ms: percentile(times, 50), p95Ms: percentile(times, 95), minMs: Math.min(...times), maxMs: Math.max(...times) };

    const t = Bun.nanoseconds();
    const passageRun = await embedBatched(service, passages, 'passage');
    const seconds = ms(t) / 1000;
    result.throughput = { texts: passages.length, batchSize: BATCH, seconds, textsPerSecond: passages.length / seconds };
    const queryRun = await embedBatched(service, queries, 'query');
    result.model ??= (await embed(service, ['x'], 'query')).model;
    result.dimensions ??= passageRun.vectors.find((v) => v)?.length;

    const ranks: number[] = [];
    const top10: string[][] = [];
    queryRun.vectors.forEach((q, i) => {
      if (!q) { ranks.push(passages.length); top10.push([]); return; } // a query the service could not embed is a miss
      const scores = passageRun.vectors.map((p) => (p ? cosine(q, p) : -Infinity)); // a missing passage is never found
      ranks.push(rankOf(scores, i));
      top10.push(topK(scores, 10).map((j) => ids[j]));
    });
    result.failed = { passages: passageRun.failed.map((i) => ids[i]), queries: queryRun.failed.map((i) => ids[i]) };
    result.quality = { queries: queries.length, passages: passages.length, recallAt1: recallAtK(ranks, 1), recallAt10: recallAtK(ranks, 10), mrr: meanReciprocalRank(ranks), ranks, top10 };
  } catch (error) {
    result.error = error instanceof Error ? error.message : String(error);
  }
  return result;
}

export function pairOverlaps(results: Result[], ids: string[]): Array<{ a: string; b: string; averageTop10Overlap: number }> {
  const index = new Map(ids.map((id, i) => [id, i]));
  const pairs: Array<{ a: string; b: string; averageTop10Overlap: number }> = [];
  const ok = results.filter((r) => r.quality);
  for (let x = 0; x < ok.length; x += 1) for (let y = x + 1; y < ok.length; y += 1) {
    const [ta, tb] = [ok[x].quality!.top10, ok[y].quality!.top10];
    const mean = ta.reduce((sum, list, q) => sum + overlapAtK(list.map((id) => index.get(id)!), tb[q].map((id) => index.get(id)!), 10), 0) / ta.length;
    pairs.push({ a: ok[x].name, b: ok[y].name, averageTop10Overlap: mean });
  }
  return pairs;
}

export function table(results: Result[], overlaps: ReturnType<typeof pairOverlaps>, header: string): string {
  const f = (v: number | undefined, d: number) => (v === undefined ? '-' : v.toFixed(d));
  const rows = results.map((r) => [r.name, r.reachable ? (r.model ?? '?') : 'UNREACHABLE', String(r.dimensions ?? '-'), f(r.latency?.p50Ms, 1), f(r.latency?.p95Ms, 1),
    f(r.throughput?.textsPerSecond, 1), f(r.quality?.recallAt1, 3), f(r.quality?.recallAt10, 3), f(r.quality?.mrr, 3)]);
  const head = ['service', 'model', 'dim', 'p50 ms', 'p95 ms', 'texts/s', 'recall@1', 'recall@10', 'MRR'];
  const widths = head.map((h, c) => Math.max(h.length, ...rows.map((row) => row[c].length)));
  const line = (cells: string[]) => cells.map((cell, c) => (c < 2 ? cell.padEnd(widths[c]) : cell.padStart(widths[c]))).join('  ');
  return [header, line(head), widths.map((w) => '-'.repeat(w)).join('  '), ...rows.map(line),
    ...results.filter((r) => r.error).map((r) => `${r.name}: ${r.error}`),
    ...results.filter((r) => r.failed?.passages.length || r.failed?.queries.length).map((r) =>
      `${r.name}: could not embed ${r.failed!.passages.length} passage(s) and ${r.failed!.queries.length} query text(s); counted as misses (ids in the JSON)`),
    ...overlaps.map((o) => `top-10 overlap ${o.a} vs ${o.b}: ${o.averageTop10Overlap.toFixed(3)}`)].join('\n');
}

async function main() {
  const options = parseArgs(Bun.argv.slice(2));
  const { docs, maxRowid, skipped } = sampleDocuments(options.db, options.seed, options.n);
  const ids = docs.map((d) => d.id);
  const passages = docs.map((d) => d.passage);
  const queries = docs.slice(0, options.queries).map((d) => d.query);
  const results: Result[] = [];
  for (const service of options.services) results.push(await measure(service, passages, queries, ids));
  const overlaps = pairOverlaps(results, ids);
  const header = `embedder-compare: N=${options.n} passages, ${options.queries} queries, seed=${options.seed}, batch=${BATCH}, db=${options.db}`;
  console.log(table(results, overlaps, header));
  mkdirSync(dirname(options.out), { recursive: true });
  writeFileSync(options.out, JSON.stringify({
    schema: 'arra.embedder-compare.v1', generatedAt: new Date().toISOString(),
    sample: { seed: options.seed, n: options.n, queries: options.queries, db: options.db, maxRowid, skipped, minTextChars: 200, passageChars: 1500, queryChars: 300,
      documents: docs.map((d) => ({ id: d.id, passageChars: d.passage.length, queryRange: [d.queryStart, d.queryEnd] })) },
    services: results, overlaps,
  }, null, 2));
  console.log(`wrote ${options.out}`);
}

if (import.meta.main) await main();
