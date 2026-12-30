/**
 * `host.traces.adopt` (#3374): MOVE unowned session traces from the default space into the plugin's own space (relic's 271
 * traces written by an older import script, since retired). Nothing is deleted or copied: trace_id, created_at, session_id, found_files,
 * project, scope, duration and agent_count stay; tenant_id, created_by, query (now the title) and updated_at change.
 * The source predicate is hard-coded (default tenant, query_type 'session', created_by NULL, never linked, written before
 * `writtenBefore`), so a plugin cannot take a trace core, a person or another plugin owns, nor one written after the cutoff.
 * One IMMEDIATE transaction: a lost race throws and rolls the whole call back. Bound parameters only (audit_log keeps SQL text).
 */
import { sqlite, db } from '@/db/index.ts';
import { auditLog } from '@/storage/audit-log.ts';
import { DEFAULT_TENANT_ID } from '@/middleware/tenant.ts';
import type { HostTraceAdoptResult } from '@/plugins/sdk/types.ts';

interface Candidate { trace_id: string; parent_trace_id: string | null; prev_trace_id: string | null; next_trace_id: string | null; child_trace_ids: string | null; distilled_to_id: string | null; awakening: string | null; status: string | null; found_learnings: string | null }
interface Taken { created_by: string | null; query_type: string | null }

export function adoptSessionTraces(owner: string, target: string, items: Array<{ sessionId: string; query: string }>, opts: { writtenBefore: number; project?: string }): HostTraceAdoptResult {
  if (target === DEFAULT_TENANT_ID) throw new Error('host.traces.adopt: the target space cannot be the default space');
  const out: HostTraceAdoptResult = { moved: {}, already: [], missing: [], refused: [] };
  const inTarget = sqlite.query<Taken, [string, string]>('SELECT created_by, query_type FROM trace_log WHERE tenant_id = ? AND session_id = ?');
  const candidates = sqlite.query<Candidate, Array<string | number>>(
    `SELECT trace_id, parent_trace_id, prev_trace_id, next_trace_id, child_trace_ids, distilled_to_id, awakening, status, found_learnings FROM trace_log
     WHERE tenant_id = ? AND session_id = ? AND query_type = 'session' AND created_by IS NULL AND updated_at <= ?${opts.project !== undefined ? ' AND project = ?' : ''}`);
  const linked = sqlite.query<{ n: number }, [string, string, string, string]>(
    `SELECT COUNT(*) AS n FROM trace_log WHERE parent_trace_id = ? OR prev_trace_id = ? OR next_trace_id = ? OR child_trace_ids LIKE '%"' || ? || '"%'`);
  const move = sqlite.query(
    `UPDATE trace_log SET tenant_id = ?, created_by = ?, query = ?, updated_at = ? WHERE trace_id = ? AND tenant_id = ? AND created_by IS NULL AND query_type = 'session'`);
  const run = sqlite.transaction(() => {
    const now = Date.now();
    for (const { sessionId, query } of items) {
      const there = inTarget.all(target, sessionId);
      if (there.length === 1 && there[0].created_by === owner && there[0].query_type === 'session') { out.already.push(sessionId); continue; }
      if (there.length > 0) { out.refused.push({ sessionId, reason: `taken in ${target}` }); continue; }
      const found = candidates.all(DEFAULT_TENANT_ID, sessionId, opts.writtenBefore, ...(opts.project !== undefined ? [opts.project] : []));
      if (found.length === 0) { out.missing.push(sessionId); continue; }
      if (found.length > 1) { out.refused.push({ sessionId, reason: 'ambiguous' }); continue; }
      const c = found[0];
      const hasLinks = c.parent_trace_id !== null || c.prev_trace_id !== null || c.next_trace_id !== null
        || (c.child_trace_ids ?? '[]') !== '[]' || c.distilled_to_id !== null || c.awakening !== null || (c.status ?? 'raw') !== 'raw' || (c.found_learnings ?? '[]') !== '[]' // files it wrote for the default space
        || (linked.get(c.trace_id, c.trace_id, c.trace_id, c.trace_id)?.n ?? 0) > 0;
      if (hasLinks) { out.refused.push({ sessionId, reason: 'linked' }); continue; }
      const changed = move.run(target, owner, query.trim(), now, c.trace_id, DEFAULT_TENANT_ID).changes;
      if (changed !== 1) throw new Error(`host.traces.adopt: ${sessionId} changed under the move; nothing was moved`);
      out.moved[sessionId] = c.trace_id;
    }
  });
  run.immediate();
  const ids = Object.values(out.moved);
  if (ids.length) {
    const what = JSON.stringify({ action: 'traces.adopt', from: DEFAULT_TENANT_ID, to: target, moved: ids.length, traceIds: ids });
    db.insert(auditLog).values({ who: owner, what, when: Date.now(), requestId: null, tenantId: target }).run();
  }
  return out;
}
