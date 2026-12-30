/**
 * Pure helpers for benchmarks/embed-http-vs-inprocess.ts (#3121 done-when 4): no I/O, so
 * tests/benchmarks/embed-hop-*.test.ts can pin each one.
 */
import { percentile } from './embedder-metrics.ts';

export type LatencySummary = { calls: number; p50Ms: number; p95Ms: number; meanMs: number; minMs: number; maxMs: number };
export type HopVerdict = { p50AddedMs: number; p95AddedMs: number; p50Pct: number; p95Pct: number; p95Within10Pct: boolean };

const STEMS = [
  'how do I restart the server', 'why is search slow', 'who owns the vault', 'หน่วยความจำของ oracle', 'release notes',
  'embedding model dimensions', 'what changed yesterday', 'ตั้งค่า plugin ยังไง', 'worktree cleanup', 'forum thread status',
  'kanban board', 'how are chunks indexed', 'วิธี deploy', 'schema migration', 'bun test failing', 'what is a trace',
  'handoff notes', 'fts5 fallback', 'ปัญหาของ index', 'retry after 503',
];

/** `n` distinct short texts (a stem plus its number), the same on every run, so no service can answer from a cache. */
export function shortTexts(n: number): string[] {
  return Array.from({ length: n }, (_, i) => `${STEMS[i % STEMS.length]} ${i + 1}`);
}

export function summarize(times: number[]): LatencySummary {
  const calls = times.length;
  const mean = calls === 0 ? 0 : times.reduce((sum, t) => sum + t, 0) / calls;
  return {
    calls, p50Ms: percentile(times, 50), p95Ms: percentile(times, 95), meanMs: mean,
    minMs: calls === 0 ? 0 : Math.min(...times), maxMs: calls === 0 ? 0 : Math.max(...times),
  };
}

/** What the HTTP hop adds over the in-process call, and whether p95 stays within the 10% the issue asks for. */
export function hopVerdict(inProcess: LatencySummary, http: LatencySummary): HopVerdict {
  const pct = (a: number, b: number) => (a === 0 ? 0 : ((b - a) / a) * 100);
  const p95Pct = pct(inProcess.p95Ms, http.p95Ms);
  return {
    p50AddedMs: http.p50Ms - inProcess.p50Ms, p95AddedMs: http.p95Ms - inProcess.p95Ms,
    p50Pct: pct(inProcess.p50Ms, http.p50Ms), p95Pct, p95Within10Pct: p95Pct <= 10,
  };
}

/**
 * Who goes first on text `i`: the two paths alternate, so a slow minute (another job on the machine, a thermal
 * step) lands on both paths about equally instead of on whichever ran second.
 */
export function inProcessFirst(i: number): boolean {
  return i % 2 === 0;
}

export type HopOptions = { texts: number; warmup: number; upstream?: string; model?: string; out: string };

export function parseHopArgs(argv: string[]): HopOptions {
  const flags = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 2) {
    if (!argv[i].startsWith('--')) throw new Error(`unexpected argument: ${argv[i]}`);
    flags.set(argv[i].slice(2), argv[i + 1] ?? '');
  }
  const int = (key: string, fallback: number, min: number) => {
    const value = flags.has(key) ? Number(flags.get(key)) : fallback;
    if (!Number.isInteger(value) || value < min) throw new Error(`--${key} must be an integer >= ${min}`);
    return value;
  };
  const upstream = flags.get('upstream')?.replace(/\/+$/, '') || undefined;
  if (upstream && !flags.get('model')) throw new Error('--upstream needs --model (the model name the service serves)');
  return {
    texts: int('texts', 200, 1), warmup: int('warmup', 10, 0), upstream, model: flags.get('model') || undefined,
    out: flags.get('out') ?? 'benchmarks/out/embed-http-vs-inprocess.json',
  };
}
