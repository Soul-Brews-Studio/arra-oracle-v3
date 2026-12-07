/**
 * The Audit page's view of GET /api/v1/audit (src/storage/audit-read.ts; Paper "L4 Audit log"): runs of search
 * bookkeeping fold into one line, entries fall under day headers, and writes read as "50 updates oracle_documents".
 */
export type AuditWrite = { op: string; table: string; rows: number };
export type AuditEntry = { requestId: string | null; who: string; at: number; from: number; writes: AuditWrite[]; bookkeeping: boolean; firstId: number; lastId: number };
export type AuditPage = { entries: AuditEntry[]; next: number | null; scanned: number };
export type AuditItem =
  | { kind: 'entry'; entry: AuditEntry }
  | { kind: 'fold'; count: number; at: number; from: number; sample: AuditWrite[]; key: string };

/** Entries in order, consecutive bookkeeping entries folded into one line (unless they are shown). */
export function foldBookkeeping(entries: AuditEntry[], show: boolean): AuditItem[] {
  const out: AuditItem[] = [];
  for (const e of entries) {
    const last = out[out.length - 1];
    if (show || !e.bookkeeping) out.push({ kind: 'entry', entry: e });
    else if (last?.kind === 'fold') { last.count++; last.from = e.from; }
    else out.push({ kind: 'fold', count: 1, at: e.at, from: e.from, sample: e.writes, key: `fold-${e.lastId}` });
  }
  return out;
}

const plural = (n: number, op: string) => `${n} ${op}${n === 1 ? '' : 's'}`;   // insert, update, delete, replace
/** "50 updates oracle_documents" */
export const writeText = (w: AuditWrite) => `${plural(w.rows, w.op)} ${w.table}`;

const two = (n: number) => String(n).padStart(2, '0');
export const timeOf = (ms: number) => { const d = new Date(ms); return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`; };

/** "Today · Mon 8 Dec", "Yesterday · Sun 7 Dec", "Sat 6 Dec" (local time). */
export function dayOf(ms: number, now = Date.now()): string {
  const d = new Date(ms), label = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  const days = Math.round((new Date(new Date(now).toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000);
  return days === 0 ? `Today · ${label}` : days === 1 ? `Yesterday · ${label}` : label;
}

export const OP_TONE: Record<string, string> = { insert: 'text-success', update: 'text-amber-400', delete: 'text-red-400', replace: 'text-amber-400' };
