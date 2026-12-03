// Background Thai NER: finds people, organisations, places, facilities and laws in Thai documents with OpenThai's
// NER head, caches them (oracle_thai_entities) and relinks the document (oracle_entity_links), so a search whose
// Thai words name one of them boosts the documents that mention it. Off unless ORACLE_THAI_NER=1 and the model is
// installed (bun scripts/openthai-fetch.ts). The model runs here only, never on the index or search path.
import type { Database } from 'bun:sqlite';
import { getOpenThai, hasThai, thaiNlpConfig, type ThaiAnalyzer } from '../nlp/openthai/index.ts';
import { linkableEntities, writeThaiEntities } from '../nlp/thai-entities.ts';
import { FTS_BY_ID } from '../search/fts-lookup.ts';
import { replaceEntityLinks } from '../search/entity-ranking.ts';
import { moveThaiEntityPointers, storedThaiEntities } from '../nlp/thai-pointers.ts';
import { span } from '../telemetry/otel.ts';

type Env = Record<string, string | undefined>;
type Doc = { id: string; tenantId: string; concepts: string; content: string; createdAt: number };
export type ThaiNerResult = { enabled: boolean; scanned: number; withEntities: number; entities: number; ms: number; error?: string };
export type ThaiNerOptions = { env?: Env; force?: boolean; limit?: number; model?: () => Promise<ThaiAnalyzer | null>; logger?: Pick<Console, 'error'> };

const BATCH = 16;              // texts per model call: keeps each synchronous stretch of pre/post-processing short
const MAX_CHARS = 20_000;      // a document's first 20k characters are read; the rest rarely adds a new name
const status = { running: false, lastRun: undefined as string | undefined, last: undefined as ThaiNerResult | undefined };

export function thaiNerConfig(env: Env = process.env) {
  const n = (raw: string | undefined, d: number, lo: number, hi: number) => { const v = Number.parseInt(raw ?? '', 10); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
  return { enabled: thaiNlpConfig(env).ner, intervalMs: n(env.ORACLE_THAI_NER_INTERVAL_MS, 10 * 60_000, 60_000, 86_400_000), limit: n(env.ORACLE_THAI_NER_LIMIT, 200, 1, 5_000) };
}

export function thaiNerStatus(env: Env = process.env) {
  const config = thaiNerConfig(env);
  return { ...status, ...config, ...(config.enabled ? {} : { disabledReason: 'set ORACLE_THAI_NER=1 (model: bun scripts/openthai-fetch.ts)' }) };
}

/** Documents with no NER cache yet, or indexed again since it was written, newest first: metadata only (2 ms on
 * the 328k-doc hub). The first version filtered Thai with GLOB over the joined text, which read every row's text
 * on the server's one thread: /api/health waited 75 s behind it. */
export function pendingDocIds(sqlite: Database, scan: number): string[] {
  return sqlite.query<{ id: string }, [number]>(`
    SELECT d.id FROM oracle_documents d LEFT JOIN oracle_thai_entities t ON t.document_id = d.id
    WHERE t.document_id IS NULL OR t.updated_at < d.indexed_at ORDER BY d.rowid DESC LIMIT ?`).all(scan).map((r) => r.id);
}

/** Text of those documents, one primary-key lookup each. */
function loadDocs(sqlite: Database, ids: string[]): Doc[] {
  const one = sqlite.query<Doc, [string]>(`
    SELECT d.id, d.tenant_id AS tenantId, d.concepts, d.created_at AS createdAt, COALESCE(f.content, '') AS content
    FROM oracle_documents d LEFT JOIN ${FTS_BY_ID} f ON f.id = d.id WHERE d.id = ? LIMIT 1`);
  return ids.map((id) => one.get(id)).filter((d): d is Doc => !!d);
}

/** Thai documents still to read (non-Thai ones on the way are marked done, without the model). */
export function pendingThaiDocs(sqlite: Database, limit: number, scan = limit * 5): Doc[] {
  const out: Doc[] = [];
  for (const doc of loadDocs(sqlite, pendingDocIds(sqlite, scan))) {
    if (hasThai(doc.content)) { if (out.length < limit) out.push(doc); continue; }
    writeThaiEntities(sqlite, { documentId: doc.id, tenantId: doc.tenantId, content: doc.content, entities: [] });
  }
  return out;
}

async function runThaiNerSweepUntraced(sqlite: Database, input: ThaiNerOptions = {}): Promise<ThaiNerResult> {
  const started = Date.now(), config = thaiNerConfig(input.env);
  const done = (r: Omit<ThaiNerResult, 'ms'>) => { status.lastRun = new Date(started).toISOString(); status.last = { ...r, ms: Date.now() - started }; return status.last; };
  if (!config.enabled && !input.force) return done({ enabled: false, scanned: 0, withEntities: 0, entities: 0 });
  try {
    const model = await (input.model ?? (() => getOpenThai(input.env)))();
    if (!model) return done({ enabled: true, scanned: 0, withEntities: 0, entities: 0, error: 'OpenThai model not installed (bun scripts/openthai-fetch.ts)' });
    const docs = span('thaiNer.pending', () => pendingThaiDocs(sqlite, input.limit ?? config.limit));
    let withEntities = 0, entities = 0;
    for (let k = 0; k < docs.length; k += BATCH) {
      const batch = docs.slice(k, k + BATCH);
      const found = await span('thaiNer.model', () => model.analyze(batch.map((d) => d.content.slice(0, MAX_CHARS)), { ner: true }), { docs: batch.length });
      span('thaiNer.write', () => batch.forEach((doc, i) => {
        const kept = linkableEntities(found[i].entities), before = storedThaiEntities(sqlite, doc.id);
        writeThaiEntities(sqlite, { documentId: doc.id, tenantId: doc.tenantId, content: doc.content, entities: kept });
        const input = { documentId: doc.id, tenantId: doc.tenantId, content: doc.content, concepts: doc.concepts };
        replaceEntityLinks(sqlite, input);
        moveThaiEntityPointers(sqlite, { documentId: doc.id, tenantId: doc.tenantId, before, after: kept.map((e) => e.text) }); // a Thai name also finds the doc
        if (kept.length) { withEntities++; entities += kept.length; }
      }));
      await new Promise((resolve) => setTimeout(resolve, 0)); // let requests in between batches
    }
    return done({ enabled: true, scanned: docs.length, withEntities, entities });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    input.logger?.error(`thai-ner: ${message}`);
    return done({ enabled: true, scanned: 0, withEntities: 0, entities: 0, error: message });
  }
}

export function createThaiNerWorker(sqlite: Database, input: ThaiNerOptions = {}) {
  let timer: ReturnType<typeof setInterval> | null = null, busy = false;
  const runOnce = async () => { if (busy) return status.last; busy = true; try { return await runThaiNerSweep(sqlite, input); } finally { busy = false; } };
  return {
    runOnce,
    start() {
      const config = thaiNerConfig(input.env);
      if (!config.enabled || timer) return;
      status.running = true;
      timer = setInterval(() => { void runOnce(); }, config.intervalMs);
      setTimeout(() => { void runOnce(); }, 5_000);
    },
    stop() { if (timer) clearInterval(timer); timer = null; status.running = false; },
  };
}

// Spans for ORACLE_OTEL=1 (src/telemetry/otel.ts); a no-op otherwise.
export function runThaiNerSweep(...args: Parameters<typeof runThaiNerSweepUntraced>): ReturnType<typeof runThaiNerSweepUntraced> { return span('worker.thaiNer', () => runThaiNerSweepUntraced(...args)); }
