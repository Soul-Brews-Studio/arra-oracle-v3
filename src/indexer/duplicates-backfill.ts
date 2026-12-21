/**
 * Fill oracle_text_fingerprint for rows that were indexed before it existed (or by a writer that does not record it).
 *
 * Read-only for the notes: the only table written is the side table. Text comes from the FTS content table by id (the
 * original, unsegmented Thai when there is one), in batches of rows in rowid order, one short transaction per batch,
 * so a writer is never held up for long and a stopped run resumes where the missing rows start.
 */
import type { Database } from 'bun:sqlite';
import { ftsContentIn } from '../search/fts-lookup.ts';
import { textFingerprint } from './text-fingerprint.ts';

export interface BackfillOptions {
  batch?: number;
  /** Count the rows that lack a fingerprint and write nothing. */
  dryRun?: boolean;
  onProgress?: (done: number) => void;
}

export interface BackfillResult {
  /** Rows without a fingerprint that were looked at. */
  scanned: number;
  written: number;
  /** No FTS row, or more than one (the text is not one document's): left without a fingerprint, never guessed. */
  skipped: number;
}

const MISSING = 'NOT EXISTS (SELECT 1 FROM oracle_text_fingerprint f WHERE f.doc_id = d.id)';

export const countMissing = (sqlite: Database): number =>
  (sqlite.query(`SELECT COUNT(*) AS n FROM oracle_documents d WHERE ${MISSING}`).get() as { n: number }).n;

export function backfillFingerprints(sqlite: Database, opts: BackfillOptions = {}): BackfillResult {
  const result: BackfillResult = { scanned: 0, written: 0, skipped: 0 };
  if (opts.dryRun) { result.scanned = countMissing(sqlite); return result; }
  const batch = Math.max(1, opts.batch ?? 2000);
  const next = sqlite.prepare(`SELECT d.rowid AS rid, d.id AS id, d.tenant_id AS tenant FROM oracle_documents d WHERE d.rowid > ? AND ${MISSING} ORDER BY d.rowid LIMIT ?`);
  const insert = sqlite.prepare('INSERT OR IGNORE INTO oracle_text_fingerprint (doc_id, tenant_id, fingerprint, chars) VALUES (?, ?, ?, ?)');
  let after = 0;
  for (;;) {
    const rows = next.all(after, batch) as Array<{ rid: number; id: string; tenant: string | null }>;
    if (rows.length === 0) return result;
    after = rows[rows.length - 1].rid;
    const text = new Map<string, string[]>();
    for (const row of sqlite.query(ftsContentIn(rows.length)).all(...rows.map((r) => r.id)) as Array<{ id: string; content: string | null }>) {
      text.set(row.id, [...(text.get(row.id) ?? []), row.content ?? '']);
    }
    sqlite.transaction(() => {
      for (const row of rows) {
        result.scanned++;
        const parts = text.get(row.id);
        if (!parts || parts.length !== 1) { result.skipped++; continue; }
        const { fingerprint, chars } = textFingerprint(parts[0]);
        result.written += insert.run(row.id, row.tenant ?? 'default', fingerprint, chars).changes;
      }
    })();
    opts.onProgress?.(result.scanned);
  }
}
