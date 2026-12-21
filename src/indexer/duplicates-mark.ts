/**
 * Mark the copies already in a database (the same rule the writer applies to a new row, duplicate-marks.ts), and undo it.
 *
 * Plan: for every fingerprint held by live rows of two or more projects, the first-indexed live row (lowest rowid) of
 * each (tenant, type, origin) group is the first copy; every live row of ANOTHER project in that group is a copy of
 * it. Each pair is then checked against the stored text of both rows (not only the recorded fingerprints, which a
 * writer that does not record them leaves stale) and dropped as `stale` when the texts are not equal.
 * Apply: batches in one short transaction each, a refused row (supersede guard) skipped and counted, never fatal.
 * Undo: clears exactly the marks that carry DUP_REASON.
 */
import type { Database } from 'bun:sqlite';
import { ftsContentIn } from '../search/fts-lookup.ts';
import { DUP_REASON } from './duplicate-marks.ts';
import { DUP_MIN_CHARS, textFingerprint } from './text-fingerprint.ts';

export interface MarkPair { id: string; successor: string; tenant: string; project: string }
export interface MarkPlan {
  pairs: MarkPair[];
  /** Fingerprints with at least one copy. */
  groups: number;
  /** Pairs dropped because the stored texts are not equal (a stale fingerprint). */
  stale: number;
  /** Copies per project, most first. */
  byProject: Array<{ project: string; copies: number }>;
}

interface Candidate { tenant_id: string; fingerprint: string; doc_id: string; project: string; type: string; origin: string | null }

export function planMarks(sqlite: Database): MarkPlan {
  const rows = sqlite.query(`SELECT f.tenant_id, f.fingerprint, f.doc_id, d.project, d.type, d.origin
    FROM oracle_text_fingerprint f JOIN oracle_documents d ON d.id = f.doc_id
    WHERE f.chars >= ? AND d.superseded_by IS NULL AND d.project IS NOT NULL AND d.tenant_id = f.tenant_id
      AND (f.tenant_id, f.fingerprint) IN (SELECT tenant_id, fingerprint FROM oracle_text_fingerprint WHERE chars >= ? GROUP BY tenant_id, fingerprint HAVING COUNT(*) > 1)
    ORDER BY f.tenant_id, f.fingerprint, d.rowid`).iterate(DUP_MIN_CHARS, DUP_MIN_CHARS) as IterableIterator<Candidate>;
  const found: Array<MarkPair & { fingerprint: string }> = [];
  let groups = 0;
  let key = '';
  let group: Candidate[] = [];
  const flush = () => {
    const first = new Map<string, Candidate>(); // (type, origin) -> lowest rowid
    for (const c of group) { const k = `${c.type}\u0000${c.origin ?? ''}`; if (!first.has(k)) first.set(k, c); }
    let any = false;
    for (const c of group) {
      const head = first.get(`${c.type}\u0000${c.origin ?? ''}`)!;
      if (head.project === c.project) continue;
      found.push({ id: c.doc_id, successor: head.doc_id, tenant: c.tenant_id, project: c.project, fingerprint: c.fingerprint });
      any = true;
    }
    if (any) groups++;
    group = [];
  };
  for (const c of rows) {
    const k = `${c.tenant_id}\u0000${c.fingerprint}`;
    if (k !== key) { flush(); key = k; }
    group.push(c);
  }
  flush();

  const verified = verifyPairs(sqlite, found);
  const counts = new Map<string, number>();
  for (const p of verified) counts.set(p.project, (counts.get(p.project) ?? 0) + 1);
  return {
    pairs: verified, groups, stale: found.length - verified.length,
    byProject: [...counts].map(([project, copies]) => ({ project, copies })).sort((a, b) => b.copies - a.copies || a.project.localeCompare(b.project)),
  };
}

/** Keep the pairs whose two stored texts really have the recorded fingerprint. */
function verifyPairs(sqlite: Database, pairs: Array<MarkPair & { fingerprint: string }>): MarkPair[] {
  const kept: MarkPair[] = [];
  for (let i = 0; i < pairs.length; i += 200) {
    const slice = pairs.slice(i, i + 200);
    const ids = [...new Set(slice.flatMap((p) => [p.id, p.successor]))];
    const text = new Map<string, string[]>();
    for (const row of sqlite.query(ftsContentIn(ids.length)).all(...ids) as Array<{ id: string; content: string | null }>) {
      text.set(row.id, [...(text.get(row.id) ?? []), row.content ?? '']);
    }
    const same = (id: string, fingerprint: string) => { const t = text.get(id); return t?.length === 1 && textFingerprint(t[0]).fingerprint === fingerprint; };
    for (const p of slice) if (same(p.id, p.fingerprint) && same(p.successor, p.fingerprint)) kept.push({ id: p.id, successor: p.successor, tenant: p.tenant, project: p.project });
  }
  return kept;
}

export interface ApplyResult { marked: number; skipped: number }

export function applyMarks(sqlite: Database, pairs: MarkPair[], opts: { batch?: number; now?: number } = {}): ApplyResult {
  const batch = Math.max(1, opts.batch ?? 500);
  const now = opts.now ?? Date.now();
  // Live rows only, and only when the first copy is still live in the same tenant: a pair planned a moment ago may be stale.
  const mark = sqlite.prepare(`UPDATE oracle_documents SET superseded_by = ?, superseded_at = ?, superseded_reason = ?
    WHERE id = ? AND tenant_id = ? AND superseded_by IS NULL
      AND EXISTS (SELECT 1 FROM oracle_documents s WHERE s.id = ? AND s.tenant_id = ? AND s.superseded_by IS NULL)`);
  const result: ApplyResult = { marked: 0, skipped: 0 };
  for (let i = 0; i < pairs.length; i += batch) {
    sqlite.transaction(() => {
      for (const p of pairs.slice(i, i + batch)) {
        try {
          const changes = mark.run(p.successor, now, DUP_REASON, p.id, p.tenant, p.successor, p.tenant).changes;
          if (changes === 1) result.marked++; else result.skipped++;
        } catch { result.skipped++; } // the supersede guard refused this row: it stays live
      }
    })();
  }
  return result;
}

export const countMarks = (sqlite: Database): number =>
  (sqlite.query('SELECT COUNT(*) AS n FROM oracle_documents WHERE superseded_reason = ?').get(DUP_REASON) as { n: number }).n;

/** Clear exactly the marks that carry DUP_REASON, 500 rows per transaction. Returns how many rows were cleared. */
export function undoMarks(sqlite: Database, opts: { batch?: number } = {}): number {
  const batch = Math.max(1, opts.batch ?? 500);
  const ids = (sqlite.query('SELECT id FROM oracle_documents WHERE superseded_reason = ?').all(DUP_REASON) as Array<{ id: string }>).map((r) => r.id);
  const clear = sqlite.prepare(`UPDATE oracle_documents SET superseded_by = NULL, superseded_at = NULL, superseded_reason = NULL WHERE id = ? AND superseded_reason = ?`);
  let cleared = 0;
  for (let i = 0; i < ids.length; i += batch) {
    sqlite.transaction(() => { for (const id of ids.slice(i, i + batch)) cleared += clear.run(id, DUP_REASON).changes; })();
  }
  return cleared;
}
