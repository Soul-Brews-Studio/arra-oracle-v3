// Old Studio compatibility stubs: helpers shared by the routes in this folder.
import { sqlite } from '../../db/index.ts';
import { currentTenantId } from '../../middleware/tenant.ts';

type SessionRow = { name: string; last_seen: number | null; traces: number };

function tenantClause(): { sql: string; params: string[] } {
  const tenantId = currentTenantId();
  return tenantId ? { sql: 'WHERE tenant_id = ?', params: [tenantId] } : { sql: '', params: [] };
}

export function sessions(): SessionRow[] {
  try {
    const where = tenantClause();
    return sqlite.prepare(`
      SELECT COALESCE(session_id, trace_id, 'unknown') as name,
             max(created_at) as last_seen,
             count(*) as traces
      FROM trace_log
      ${where.sql}
      GROUP BY COALESCE(session_id, trace_id, 'unknown')
      ORDER BY last_seen DESC
      LIMIT 100
    `).all(...where.params) as SessionRow[];
  } catch {
    return [];
  }
}

export function bodyKeys(body: unknown): string[] {
  return body && typeof body === 'object' && !Array.isArray(body) ? Object.keys(body).slice(0, 20) : [];
}

export function base(source: string) {
  return { success: true, ok: true, source, compat: 'old-studio', checked_at: new Date().toISOString() };
}
