/**
 * A note copied into two vaults is indexed twice. Both rows are kept (every vault stays complete), the copy is marked
 * superseded by the first-indexed one, and search folds a superseded hit into its successor, so the note shows once.
 *
 * The writer (write-doc.ts) calls `record` for every row it writes: it stores the text fingerprint, then marks the row
 * when a LIVE row of ANOTHER project, same tenant, type and origin, has the same fingerprint (the first-indexed one,
 * by rowid, which an upsert never changes). Both projects must be named: a note without a project is universal and
 * is not anyone's copy. A chunk under DUP_MIN_CHARS is recorded but never marked.
 *
 * The mark carries DUP_REASON, so `--undo` (duplicates-cli.ts) removes exactly these marks and nothing else, and a
 * re-read keeps it (the upsert clears every other mark). `record` also keeps the marks true as texts move: a row
 * whose text changed loses its mark unless a copy still exists, and the copies of a row whose text changed are released.
 */
import type { Database } from 'bun:sqlite';
import { DUP_MIN_CHARS, textFingerprint } from './text-fingerprint.ts';

export const DUP_REASON = 'identity:dup-text:v1 duplicate of a note in another vault';

/** On by default; `ORACLE_INDEX_CROSS_VAULT_DUPLICATES=0` (or off/false/no) turns the marking off. Fingerprints are still recorded. */
export function crossVaultMarkingOn(env: Record<string, string | undefined> = process.env): boolean {
  return !/^(0|off|false|no)$/i.test((env.ORACLE_INDEX_CROSS_VAULT_DUPLICATES ?? '').trim());
}

export function hasFingerprintTable(sqlite: Database): boolean {
  return sqlite.query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'oracle_text_fingerprint'").get() !== null;
}

export interface DupMarker {
  /** `text` is what the writer stores for the chunk. Call it after the document row exists. */
  record(docId: string, text: string): void;
}

/** The first-indexed live row of another project with the same text, for the row `r` (bound twice: fingerprint, id). */
export const FIRST_COPY_SQL = `SELECT d.id AS id FROM oracle_documents r
  JOIN oracle_text_fingerprint f ON f.tenant_id = r.tenant_id AND f.fingerprint = ?
  JOIN oracle_documents d ON d.id = f.doc_id
  WHERE r.id = ? AND d.id != r.id AND d.tenant_id = r.tenant_id AND d.type = r.type AND d.origin IS r.origin
    AND d.superseded_by IS NULL AND d.project IS NOT NULL AND r.project IS NOT NULL AND d.project != r.project
  ORDER BY d.rowid LIMIT 1`;

/** null when the database has no fingerprint table (a hand-built schema): the writer then does what it did before. */
export function makeDupMarker(sqlite: Database, tenantId: string, now: number, marking = crossVaultMarkingOn()): DupMarker | null {
  if (!hasFingerprintTable(sqlite)) return null;
  const previous = sqlite.prepare('SELECT fingerprint FROM oracle_text_fingerprint WHERE doc_id = ?');
  const store = sqlite.prepare(`INSERT INTO oracle_text_fingerprint (doc_id, tenant_id, fingerprint, chars) VALUES (?, ?, ?, ?)
    ON CONFLICT(doc_id) DO UPDATE SET tenant_id = excluded.tenant_id, fingerprint = excluded.fingerprint, chars = excluded.chars`);
  const firstCopy = sqlite.prepare(FIRST_COPY_SQL);
  const mark = sqlite.prepare(`UPDATE oracle_documents SET superseded_by = ?, superseded_at = ?, superseded_reason = ?
    WHERE id = ? AND tenant_id = ? AND (superseded_by IS NULL OR (superseded_reason = ? AND superseded_by != ?))`);
  const unmark = sqlite.prepare(`UPDATE oracle_documents SET superseded_by = NULL, superseded_at = NULL, superseded_reason = NULL
    WHERE id = ? AND superseded_reason = ?`);
  const releaseCopies = sqlite.prepare(`UPDATE oracle_documents SET superseded_by = NULL, superseded_at = NULL, superseded_reason = NULL
    WHERE superseded_by = ? AND superseded_reason = ? AND id NOT IN (SELECT doc_id FROM oracle_text_fingerprint WHERE fingerprint = ?)`);

  return {
    record(docId, text) {
      const { fingerprint, chars } = textFingerprint(text);
      const before = previous.get(docId) as { fingerprint: string } | null;
      store.run(docId, tenantId, fingerprint, chars);
      // The copies marked as copies of this row no longer are, if its text moved on.
      if (before && before.fingerprint !== fingerprint) releaseCopies.run(docId, DUP_REASON, fingerprint);
      if (!marking) return;
      const first = chars >= DUP_MIN_CHARS ? firstCopy.get(fingerprint, docId) as { id: string } | null : null;
      if (!first) { unmark.run(docId, DUP_REASON); return; }
      try {
        mark.run(first.id, now, DUP_REASON, docId, tenantId, DUP_REASON, first.id);
      } catch { /* the supersede guard (migration 0032) refused: the row stays live, which is always safe */ }
    },
  };
}

/** Rows deleted from the index: the copies marked as theirs are the only copies left, so they go live again. */
export function releaseMarksTo(sqlite: Database, deletedIds: string[]): number {
  let released = 0;
  for (let i = 0; i < deletedIds.length; i += 500) {
    const batch = deletedIds.slice(i, i + 500);
    released += sqlite.prepare(`UPDATE oracle_documents SET superseded_by = NULL, superseded_at = NULL, superseded_reason = NULL
      WHERE superseded_reason = ? AND superseded_by IN (${batch.map(() => '?').join(',')})`).run(DUP_REASON, ...batch).changes;
  }
  return released;
}

/** The chunks of a slice that are marked copies: they get no vector job, the first copy carries the vector. */
export function withoutMarkedCopies<T extends { id: string }>(sqlite: Database, docs: T[]): { kept: T[]; marked: number } {
  if (docs.length === 0) return { kept: docs, marked: 0 };
  const ids = [...new Set(docs.map((d) => d.id))];
  const marked = new Set<string>();
  for (let i = 0; i < ids.length; i += 500) {
    const batch = ids.slice(i, i + 500);
    const rows = sqlite.query(`SELECT id FROM oracle_documents WHERE superseded_reason = ? AND id IN (${batch.map(() => '?').join(',')})`).all(DUP_REASON, ...batch) as Array<{ id: string }>;
    for (const row of rows) marked.add(row.id);
  }
  return marked.size === 0 ? { kept: docs, marked: 0 } : { kept: docs.filter((d) => !marked.has(d.id)), marked: marked.size };
}
