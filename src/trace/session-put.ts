/**
 * `host.traces.put` (#3374): one external session = one trace of the plugin, keyed by (tenant, sessionId).
 * The ONLY writers of `trace_log.created_by` are this file and session-adopt.ts. Every value is a bound parameter: the
 * audit_log observer stores the SQL text of each write, so a title or path must never be spliced into it.
 * The whole call is one IMMEDIATE transaction: two processes on one db cannot both insert a session, and a unique-index
 * violation (idx_trace_owned_session) rolls the call back.
 */
import { randomUUID } from 'node:crypto';
import { sqlite } from '@/db/index.ts';
import { traceCreatedAt } from './store.ts';
import type { HostTracePut, HostTracePutResult } from '@/plugins/sdk/types.ts';

interface Existing { trace_id: string; created_by: string | null; query: string; found_files: string | null; duration_ms: number | null; agent_count: number | null; project: string | null; scope: string | null }

const COLUMNS = `trace_id, tenant_id, query, query_type, found_files, found_commits, found_issues, found_retrospectives, found_learnings,
  found_resonance, file_count, commit_count, issue_count, depth, parent_trace_id, child_trace_ids, scope, project, session_id,
  agent_count, duration_ms, status, created_by, created_at, updated_at`;

export function putSessionTraces(owner: string, tenantId: string, items: HostTracePut[]): HostTracePutResult {
  const out: HostTracePutResult = { ids: {}, created: [], updated: [], unchanged: [], refused: [] };
  const find = sqlite.query<Existing, [string, string]>(
    'SELECT trace_id, created_by, query, found_files, duration_ms, agent_count, project, scope FROM trace_log WHERE tenant_id = ? AND session_id = ?');
  const insert = sqlite.query(`INSERT INTO trace_log (${COLUMNS}) VALUES (?, ?, ?, 'session', ?, '[]', '[]', '[]', '[]', '[]', ?, 0, 0, 0, NULL, '[]', ?, ?, ?, ?, ?, 'raw', ?, ?, ?)`);
  const update = sqlite.query(
    'UPDATE trace_log SET query = ?, found_files = ?, file_count = ?, duration_ms = ?, agent_count = ?, project = ?, scope = ?, updated_at = ? WHERE trace_id = ? AND tenant_id = ? AND created_by = ?');
  const run = sqlite.transaction(() => {
    const now = Date.now();
    for (const item of items) {
      const query = item.query.trim();
      const files = item.foundFiles ?? [];
      const filesJson = JSON.stringify(files);
      const project = item.project ?? null;
      const scope = item.scope ?? 'project';
      const agents = item.agentCount ?? 1;
      const duration = item.durationMs ?? null;
      const rows = find.all(tenantId, item.sessionId);
      if (rows.length === 0) {
        const traceId = randomUUID();
        insert.run(traceId, tenantId, query, filesJson, files.length, scope, project, item.sessionId, agents, duration, owner, traceCreatedAt(item.createdAt, now), now);
        out.ids[item.sessionId] = traceId;
        out.created.push(item.sessionId);
        continue;
      }
      const row = rows[0];
      if (rows.length !== 1 || row.created_by !== owner) { out.refused.push(item.sessionId); continue; }
      out.ids[item.sessionId] = row.trace_id;
      const same = row.query === query && row.found_files === filesJson && row.duration_ms === duration && row.agent_count === agents && row.project === project && row.scope === scope;
      if (same) { out.unchanged.push(item.sessionId); continue; }
      update.run(query, filesJson, files.length, duration, agents, project, scope, now, row.trace_id, tenantId, owner);
      out.updated.push(item.sessionId);
    }
  });
  run.immediate();
  return out;
}
