/**
 * Mark the old-shape retro rows superseded by their new-shape rows (Cluster A, PR2). What matches is in
 * retro-rekey-plan.ts. Nothing is deleted: a mark is three columns on the old row, and every mark made here
 * carries RETRO_REKEY_REASON, so an undo finds exactly these and nothing else.
 */
import type { Database } from 'bun:sqlite';
import type { OracleDocument } from '../types.ts';
import { planRekeys, type RekeyCandidate, type RekeyPlan } from './retro-rekey-plan.ts';
import { retroIdKey } from './retro-id-key.ts';

export const RETRO_REKEY_REASON = 're-keyed: retro id carries its path';
export const REKEY_BATCH = 500;

export interface ApplyResult { marked: number; skipped: number; failed: number }

/**
 * One transaction per batch. The WHERE re-checks what the plan assumed (still live, still the indexer's), so a row
 * a person superseded since the plan is skipped, not overwritten. A trigger refusal (migration 0032: another
 * tenant, a cycle) is caught per row: one bad row does not roll back its batch.
 */
export function applyRekeys(sqlite: Database, plans: RekeyPlan[], now = Date.now()): ApplyResult {
  const mark = sqlite.prepare(
    `UPDATE oracle_documents SET superseded_by = ?, superseded_at = ?, superseded_reason = ?
     WHERE id = ? AND tenant_id = ? AND superseded_by IS NULL AND superseded_at IS NULL
     AND (created_by = 'indexer' OR created_by IS NULL)`,
  );
  const result: ApplyResult = { marked: 0, skipped: 0, failed: 0 };
  for (let i = 0; i < plans.length; i += REKEY_BATCH) {
    sqlite.transaction(() => {
      for (const p of plans.slice(i, i + REKEY_BATCH)) {
        try {
          const changes = mark.run(p.successorId, now, RETRO_REKEY_REASON, p.oldId, p.tenantId).changes;
          if (changes === 1) result.marked++; else result.skipped++;
        } catch { result.failed++; }
      }
    })();
  }
  return result;
}

/** Clear the marks made by this step and no others. Returns how many rows were cleared. */
export function undoRekeys(sqlite: Database): number {
  return sqlite.prepare(
    `UPDATE oracle_documents SET superseded_by = NULL, superseded_at = NULL, superseded_reason = NULL
     WHERE superseded_by IS NOT NULL AND superseded_reason = ?`,
  ).run(RETRO_REKEY_REASON).changes;
}

/** Every live new-shape retro row of a database (id, source_file, tenant): the CLI's candidates. */
export function loadRekeyCandidates(sqlite: Database): RekeyCandidate[] {
  const rows = sqlite.prepare(
    `SELECT id, source_file, tenant_id FROM oracle_documents
     WHERE type = 'retro' AND superseded_by IS NULL AND instr(id, '/') > 0`,
  ).all() as Array<{ id: string; source_file: string; tenant_id: string }>;
  return rows.map((r) => ({ id: r.id, sourceFile: r.source_file, tenantId: r.tenant_id }));
}

/**
 * A projection for a database nobody has re-read yet: the new-shape rows a re-read of the same files would write
 * (same sections, same chunks), made up from the old rows' source_file. For the dry run's counts only.
 */
export function projectedRekeyCandidates(sqlite: Database): RekeyCandidate[] {
  const rows = sqlite.prepare(
    `SELECT id, source_file, tenant_id FROM oracle_documents
     WHERE type = 'retro' AND instr(id, '/') = 0 AND superseded_by IS NULL AND superseded_at IS NULL
     AND (created_by = 'indexer' OR created_by IS NULL)`,
  ).all() as Array<{ id: string; source_file: string; tenant_id: string }>;
  const out: RekeyCandidate[] = [];
  for (const r of rows) {
    const prefix = r.tenant_id !== 'default' && r.id.startsWith(`${r.tenant_id}:`) ? `${r.tenant_id}:` : '';
    const m = r.id.slice(prefix.length).match(/^retro_.+?_(\d+)(__chunk_\d+)?$/);
    if (m) out.push({ id: `${prefix}retro_${retroIdKey(r.source_file)}_${m[1]}${m[2] ?? ''}`, sourceFile: r.source_file, tenantId: r.tenant_id });
  }
  return out;
}

/** The indexer's step: the retro documents this run wrote replace their old-shape rows. Returns the rows marked. */
export async function markRekeyedRetros(sqlite: Database, written: OracleDocument[], tenantId: string, yieldTurn?: () => Promise<void>): Promise<number> {
  const candidates = written.filter((d) => d.type === 'retro').map((d) => ({ id: d.id, sourceFile: d.source_file, tenantId }));
  if (candidates.length === 0) return 0;
  const plans = await planRekeys(sqlite, candidates, yieldTurn);
  let marked = 0;
  for (let i = 0; i < plans.length; i += REKEY_BATCH) {
    const r = applyRekeys(sqlite, plans.slice(i, i + REKEY_BATCH));
    marked += r.marked;
    if (r.failed > 0) console.warn(`[Indexer] re-key: ${r.failed} old retro row(s) could not be marked (database refused the supersede)`);
    if (yieldTurn) await yieldTurn();
  }
  return marked;
}
