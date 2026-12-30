/** `host.traces.list` (#3374): this plugin's session traces in the ONE space asked for. All bound parameters. */
import { sqlite } from '@/db/index.ts';
import { SESSION_ID_RE } from './session-check.ts';
import type { HostTraceListQuery, HostTraceRow } from '@/plugins/sdk/types.ts';

interface Row { trace_id: string; session_id: string | null; query: string; project: string | null; created_by: string | null; file_count: number | null; agent_count: number | null; duration_ms: number | null; status: string | null; created_at: number; updated_at: number }

function intIn(v: unknown, min: number, max: number, fallback: number, name: string): number {
  if (v === undefined) return fallback;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) throw new Error(`host.traces.list: ${name} must be an integer from ${min} to ${max}`);
  return v;
}

export function listSessionTraces(owner: string, tenantId: string, q: HostTraceListQuery = {}): { traces: HostTraceRow[]; total: number; hasMore: boolean } {
  const limit = intIn(q.limit, 1, 500, 100, 'limit');
  const offset = intIn(q.offset, 0, 100000, 0, 'offset');
  const where = ["tenant_id = ?", "query_type = 'session'"];
  const params: Array<string | number> = [tenantId];
  if (q.mine !== false) { where.push('created_by = ?'); params.push(owner); }
  if (q.sessionIds !== undefined) {
    const ids = q.sessionIds;
    if (!Array.isArray(ids) || ids.length > 500 || ids.some((id) => typeof id !== 'string' || !SESSION_ID_RE.test(id))) throw new Error('host.traces.list: sessionIds must be an array of up to 500 valid session ids');
    if (ids.length === 0) return { traces: [], total: 0, hasMore: false };
    where.push(`session_id IN (${ids.map(() => '?').join(',')})`); params.push(...ids);
  }
  if (q.project !== undefined) {
    if (typeof q.project !== 'string' || q.project.length > 200) throw new Error('host.traces.list: project must be text of up to 200 characters');
    where.push('project = ?'); params.push(q.project);
  }
  const clause = where.join(' AND ');
  const total = (sqlite.query<{ n: number }, Array<string | number>>(`SELECT COUNT(*) AS n FROM trace_log WHERE ${clause}`).get(...params))?.n ?? 0;
  const rows = sqlite.query<Row, Array<string | number>>(
    `SELECT trace_id, session_id, query, project, created_by, file_count, agent_count, duration_ms, status, created_at, updated_at FROM trace_log WHERE ${clause} ORDER BY created_at DESC, trace_id LIMIT ? OFFSET ?`)
    .all(...params, limit, offset);
  return {
    traces: rows.map((r) => ({ traceId: r.trace_id, sessionId: r.session_id, query: r.query, project: r.project, createdBy: r.created_by, fileCount: r.file_count ?? 0, agentCount: r.agent_count ?? 1, durationMs: r.duration_ms, status: r.status ?? 'raw', createdAt: r.created_at, updatedAt: r.updated_at })),
    total,
    hasMore: offset + rows.length < total,
  };
}
