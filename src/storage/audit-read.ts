/**
 * The audit log read back, for Studio's Audit page (Nat 2026-12-07: "wtf of audit log? any ui?"; Paper "L4 Audit
 * log"). Rows are grouped by request, so one HTTP or MCP request is one entry: its verbs, tables and row counts.
 * Statements hold ? for every value, so no value is ever shown. Pages by id (the primary key), newest first.
 * Rows written outside a request (no request id: system writes with ORACLE_AUDIT_SYSTEM=1) group by who and minute.
 */
import type { Database } from 'bun:sqlite';
import { spaceSql as spaceSqlOf } from '../middleware/space-id.ts';

export type AuditRow = { id: number; who: string; what: string; when: number; request_id: string | null; tenant_id?: string | null };
export type AuditWrite = { op: string; table: string; rows: number };
export type AuditEntry = {
  requestId: string | null; who: string;
  /** newest and oldest write of the entry, ms */
  at: number; from: number;
  writes: AuditWrite[];
  /** only what a search writes about itself (hit counts, access rows, the search log) */
  bookkeeping: boolean;
  firstId: number; lastId: number;
  /** the space of the entry's newest row; null for a row from before migration 0061 */
  tenantId: string | null;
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
    const k = `${r.tenant_id ?? ''}|${r.request_id ?? `${r.who}|${Math.floor(r.when / 60_000)}`}`; // a request is one space; a minute of system rows is one per space
    if (!out.length || k !== key) {
      key = k; counts = new Map();
      out.push({ requestId: r.request_id, who: r.who, at: r.when, from: r.when, writes: [], bookkeeping: true, firstId: r.id, lastId: r.id, tenantId: r.tenant_id ?? null });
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

/** Whose rows a read may see. A named space sees its own only; `all` is an admin's read of every space except the private ones (and the rows from before migration 0061: they carry no space, so none can be told from a private space's). */
export type AuditScope = { tenant: string } | { all: true; exceptSpaces?: string[] };

/** One page of entries older than `before` (an id), optionally for one `who`, inside `scope`. `next` is the id to pass on. */
export function readAuditPage(sqlite: Pick<Database, 'prepare'>, scope: AuditScope, opts: { before?: number; who?: string; limit?: number } = {}): AuditPage {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  const excluded = 'all' in scope ? scope.exceptSpaces ?? [] : [];
  const own = 'tenant' in scope ? spaceSqlOf('tenant_id', scope.tenant) : null; // the space's id, in any case an earlier build stored (#3388)
  const spaceSql = own
    ? `AND ${own.sql}`
    : excluded.length ? `AND tenant_id IS NOT NULL AND lower(tenant_id) NOT IN (${excluded.map(() => '?').join(',')})` : 'AND tenant_id IS NOT NULL';
  const spaceArgs: string[] = own ? own.params : excluded.map((id) => id.toLowerCase());
  const stmt = sqlite.prepare(`SELECT id, who, what, "when", request_id, tenant_id FROM audit_log
    WHERE id < ? ${spaceSql} ${opts.who ? 'AND who = ?' : ''} ORDER BY id DESC LIMIT ${BATCH}`);
  const rows: AuditRow[] = [];
  let cursor = opts.before ?? Number.MAX_SAFE_INTEGER, exhausted = false;
  while (rows.length < MAX_SCAN) {
    const args = [cursor, ...spaceArgs, ...(opts.who ? [opts.who] : [])];
    const batch = stmt.all(...args) as AuditRow[];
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
