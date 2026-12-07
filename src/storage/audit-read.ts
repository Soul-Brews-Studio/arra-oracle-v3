/**
 * The audit log read back, for Studio's Audit page (Nat 2026-12-07: "wtf of audit log? any ui?"; Paper "L4 Audit
 * log"). Rows are grouped by request, so one HTTP or MCP request is one entry: its verbs, tables and row counts.
 * Statements hold ? for every value, so no value is ever shown. Pages by id (the primary key), newest first.
 * Rows written outside a request (no request id: system writes with ORACLE_AUDIT_SYSTEM=1) group by who and minute.
 */
import type { Database } from 'bun:sqlite';

export type AuditRow = { id: number; who: string; what: string; when: number; request_id: string | null };
export type AuditWrite = { op: string; table: string; rows: number };
export type AuditEntry = {
  requestId: string | null; who: string;
  /** newest and oldest write of the entry, ms */
  at: number; from: number;
  writes: AuditWrite[];
  /** only what a search writes about itself (hit counts, access rows, the search log) */
  bookkeeping: boolean;
  firstId: number; lastId: number;
};
export type AuditPage = { entries: AuditEntry[]; next: number | null; scanned: number };

const STATEMENT = /^(insert(?:\s+or\s+\w+)?\s+into|replace\s+into|update|delete\s+from)\s+((?:"[^"]+"|\w+)(?:\s*\.\s*(?:"[^"]+"|\w+))?)/i;

export function writeOf(what: string): { op: string; table: string; usage: boolean } {
  const m = STATEMENT.exec(what.trimStart());
  if (!m) return { op: 'write', table: '?', usage: false };
  const verb = m[1].toLowerCase();
  const op = verb.startsWith('insert') ? 'insert' : verb.split(/\s+/)[0];
  const table = (m[2].split('.').pop() ?? m[2]).replace(/"/g, '').trim();
  return { op, table, usage: /set\s+"?usage_count"?/i.test(what) };
}

const BOOKKEEPING = new Set(['search_log', 'document_access']);
const isBookkeeping = (w: ReturnType<typeof writeOf>) =>
  BOOKKEEPING.has(w.table) || (w.table === 'oracle_documents' && w.op === 'update' && w.usage);

/** Group newest-first rows into entries: one per request id, or per who and minute without one. */
export function groupAudit(rows: AuditRow[]): AuditEntry[] {
  const out: AuditEntry[] = [];
  let key = '', counts = new Map<string, AuditWrite>();
  for (const r of rows) {
    const k = r.request_id ?? `${r.who}|${Math.floor(r.when / 60_000)}`;
    if (!out.length || k !== key) {
      key = k; counts = new Map();
      out.push({ requestId: r.request_id, who: r.who, at: r.when, from: r.when, writes: [], bookkeeping: true, firstId: r.id, lastId: r.id });
    }
    const e = out[out.length - 1], w = writeOf(r.what), wk = `${w.op} ${w.table}`;
    const c = counts.get(wk);
    if (c) c.rows++; else { const n = { op: w.op, table: w.table, rows: 1 }; counts.set(wk, n); e.writes.push(n); }
    if (!isBookkeeping(w)) e.bookkeeping = false;
    e.from = Math.min(e.from, r.when); e.firstId = r.id;
  }
  return out;
}

const BATCH = 1000, MAX_SCAN = 20_000;

/** One page of entries older than `before` (an id), optionally for one `who`. `next` is the id to pass on. */
export function readAuditPage(sqlite: Pick<Database, 'prepare'>, opts: { before?: number; who?: string; limit?: number } = {}): AuditPage {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  const stmt = sqlite.prepare(`SELECT id, who, what, "when", request_id FROM audit_log
    WHERE id < ? ${opts.who ? 'AND who = ?' : ''} ORDER BY id DESC LIMIT ${BATCH}`);
  const rows: AuditRow[] = [];
  let cursor = opts.before ?? Number.MAX_SAFE_INTEGER, exhausted = false;
  while (rows.length < MAX_SCAN) {
    const batch = (opts.who ? stmt.all(cursor, opts.who) : stmt.all(cursor)) as AuditRow[];
    rows.push(...batch);
    if (batch.length < BATCH) { exhausted = true; break; }
    cursor = batch[batch.length - 1].id;
    if (groupAudit(rows).length > limit) break;
  }
  let entries = groupAudit(rows);
  if (!exhausted && entries.length > 1) entries = entries.slice(0, -1);   // the oldest entry may go on below
  const more = !exhausted || entries.length > limit;
  entries = entries.slice(0, limit);
  return { entries, next: more && entries.length ? entries[entries.length - 1].firstId : null, scanned: rows.length };
}
