#!/usr/bin/env bun
// Speed of every search/index module, on real data, in one table: what is fast, what is slow, and so which
// job each one suits. Read-only: opens the database read-only and only sends GET requests and embed calls.
//   bun scripts/bench-modules.ts --db <oracle.db> [--url http://127.0.0.1:47944] [--tenant neo]
//     [--embed 'ane=http://127.0.0.1:11445#embeddinggemma:ane-w8a16'] [--embed 'gpu=http://127.0.0.1:11434#bge-m3']
//     [--openthai <dir>] [--n 200] [--json out.json]
import { Database } from 'bun:sqlite';
import { chunkText } from '../src/indexer/chunker.ts';
import { getOpenThai } from '../src/nlp/openthai/index.ts';
import { entitySignalsForCandidates } from '../src/search/entity-ranking.ts';
import { queryPointerIndex } from '../src/search/pointer-index.ts';
import { thaiQueryKeys } from '../src/search/thai-query-keys.ts';
import { extractEntities } from '../src/vector/entities.ts';

const args = process.argv.slice(2);
const opt = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const all = (k: string) => args.flatMap((a, i) => (a === k ? [args[i + 1]] : []));
const DB = opt('--db'), URL_ = opt('--url'), TENANT = opt('--tenant'), N = Number(opt('--n') ?? 200);
if (!DB) throw new Error('--db <oracle.db> is required');

type Row = { module: string; unit: string; n: number; p50: number; p95: number; perItem?: number; note?: string };
const rows: Row[] = [];
const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor((s.length - 1) * p))] ?? 0; };
const r1 = (x: number) => Math.round(x * 10) / 10;

async function time(module: string, unit: string, n: number, runs: number, fn: () => unknown | Promise<unknown>, note?: string) {
  const ms: number[] = [];
  for (let i = 0; i < runs; i++) { const t = performance.now(); await fn(); ms.push(performance.now() - t); }
  const p50 = pct(ms, 0.5);
  rows.push({ module, unit, n, p50: r1(p50), p95: r1(pct(ms, 0.95)), perItem: n > 1 ? r1(p50 / n * 1000) / 1000 : undefined, note });
  console.error(`  ${module.padEnd(34)} p50 ${r1(p50)} ms${note ? `  (${note})` : ''}`);
}

const db = new Database(DB, { readonly: true });
const sample = (thai: boolean) => db.query<{ id: string; tenant: string; c: string }, [number]>(`
  SELECT c0 AS id, (SELECT tenant_id FROM oracle_documents d WHERE d.id = c0) AS tenant, c1 AS c FROM oracle_fts_content
  WHERE rowid IN (SELECT rowid FROM oracle_fts_content ORDER BY rowid DESC LIMIT 20000)
    AND ${thai ? '' : 'NOT '}c1 GLOB '*[ก-๛]*' LIMIT ?`).all(N);
const thai = sample(true), eng = sample(false);
const thaiText = thai.map((d) => d.c.slice(0, 4000)), engText = eng.map((d) => d.c.slice(0, 4000));
const chars = (xs: string[]) => xs.reduce((s, x) => s + x.length, 0);
console.error(`sample: ${thai.length} Thai docs (${chars(thaiText)} chars), ${eng.length} other docs (${chars(engText)} chars)`);

// 1 ── text: word cuts, chunking, entity extraction (in process)
const seg = new Intl.Segmenter('th', { granularity: 'word' });
await time('Thai words: Intl.Segmenter', 'batch', thai.length, 5, () => thaiText.forEach((t) => [...seg.segment(t)]));
await time('chunker (800-char chunks)', 'batch', thai.length + eng.length, 5, () => [...thaiText, ...engText].forEach((t) => chunkText(t)));
await time('entity regex extractor', 'batch', thai.length + eng.length, 5, () => [...thaiText, ...engText].forEach((t) => extractEntities(t)));
await time('Thai query keys (n-grams)', 'query', 1, 50, () => thaiQueryKeys('ฝนตกหนักที่เชียงใหม่ กรมอุตุนิยมวิทยาประกาศเตือน'));

// 2 ── OpenThai on its own thread (optional)
if (opt('--openthai')) {
  const nlp = await getOpenThai({ ORACLE_OPENTHAI_DIR: opt('--openthai') });
  if (nlp) {
    const few = thaiText.slice(0, 64);
    await time('OpenThai words', 'batch', few.length, 2, () => nlp.analyze(few));
    await time('OpenThai words+sentences', 'batch', few.length, 2, () => nlp.analyze(few, { sentences: true }));
    await time('OpenThai words+NER', 'batch', few.length, 2, () => nlp.analyze(few, { ner: true }));
  } else console.error('  OpenThai: not installed, skipped');
}

// 3 ── embedders (one HTTP call per batch of 16 texts)
for (const spec of all('--embed')) {
  const m = /^([^=]+)=(https?:\/\/[^#]+)#(.+)$/.exec(spec);
  if (!m) throw new Error(`--embed name=url#model, got ${spec}`);
  const [, name, base, model] = m;
  const embed = async (input: string[]) => {
    const res = await fetch(`${base}/api/embed`, { method: 'POST', body: JSON.stringify({ model, input }) });
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    return ((await res.json()) as { embeddings: number[][] }).embeddings;
  };
  try {
    const dims = (await embed(['warm up']))[0]?.length;
    await time(`embed ${name} short (1 query)`, 'call', 1, 10, () => embed(['ฝนตกที่เชียงใหม่']), `${model}, ${dims}d`);
    await time(`embed ${name} 16 Thai chunks`, 'call', 16, 3, () => embed(thaiText.slice(0, 16).map((t) => t.slice(0, 800))));
    await time(`embed ${name} 16 other chunks`, 'call', 16, 3, () => embed(engText.slice(0, 16).map((t) => t.slice(0, 800))));
  } catch (error) { console.error(`  embed ${name}: ${error instanceof Error ? error.message : error}`); }
}

// 4 ── index lookups (in process, read-only)
const tenant = TENANT ?? thai[0]?.tenant ?? 'default';
const ids = thai.slice(0, 100).map((d) => d.id);
await time('pointer index lookup (Thai query)', 'query', 1, 20, () => queryPointerIndex(db, { query: 'งานของกรมอุตุนิยมวิทยา', tenantId: tenant }));
await time('entity rerank signals (100 cands)', 'query', 1, 20, () => entitySignalsForCandidates(db, ids, 'ฝนตกที่เชียงใหม่ Cloudflare Workers', tenant));
await time('FTS5 MATCH (Thai phrase)', 'query', 1, 20, () => db.query("SELECT c0 FROM oracle_fts_content WHERE rowid IN (SELECT rowid FROM oracle_fts WHERE oracle_fts MATCH ? LIMIT 20)").all('"ฝน ตก"'));
await time('FTS5 MATCH (English)', 'query', 1, 20, () => db.query("SELECT c0 FROM oracle_fts_content WHERE rowid IN (SELECT rowid FROM oracle_fts WHERE oracle_fts MATCH ? LIMIT 20)").all('oracle'));

// 5 ── live server (GET only)
if (URL_) {
  const headers: Record<string, string> = TENANT ? { 'X-Oracle-Tenant': TENANT } : {};
  const get = async (path: string) => { const r = await fetch(`${URL_}${path}`, { headers, redirect: 'follow' }); await r.arrayBuffer(); if (!r.ok) throw new Error(`${path}: ${r.status}`); };
  const q = (s: string) => encodeURIComponent(s);
  for (const [name, path] of [
    ['GET /api/health', '/api/health'], ['GET /api/stats', '/api/stats'],
    ['search fts (English)', `/api/search?q=${q('oracle memory')}&mode=fts&limit=10`],
    ['search fts (Thai)', `/api/search?q=${q('ฝนตกที่เชียงใหม่')}&mode=fts&limit=10`],
    ['search vector (English)', `/api/search?q=${q('oracle memory')}&mode=vector&limit=10`],
    ['search vector (Thai)', `/api/search?q=${q('ฝนตกที่เชียงใหม่')}&mode=vector&limit=10`],
    ['search hybrid (English)', `/api/search?q=${q('oracle memory')}&mode=hybrid&limit=10`],
    ['search hybrid (Thai)', `/api/search?q=${q('ฝนตกที่เชียงใหม่')}&mode=hybrid&limit=10`],
  ] as const) {
    try { await get(path); await time(name, 'request', 1, 8, () => get(path)); }
    catch (error) { console.error(`  ${name}: ${error instanceof Error ? error.message : error}`); }
  }
}

const table = ['| module | p50 ms | p95 ms | items | ms per item | note |', '|---|---:|---:|---:|---:|---|',
  ...rows.map((r) => `| ${r.module} | ${r.p50} | ${r.p95} | ${r.n} | ${r.perItem ?? ''} | ${r.note ?? ''} |`)].join('\n');
console.log(table);
if (opt('--json')) await Bun.write(opt('--json')!, JSON.stringify({ at: new Date().toISOString(), rows }, null, 2));
process.exit(0);
