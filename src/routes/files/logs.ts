import { desc, eq } from 'drizzle-orm';
import { db, searchLog, sqlite } from '@/db/index.ts';
import { logsQuery } from './model.ts';
import { readLoggedResults } from '@/server/search-log-results.ts';
import { canonicalSpaceId } from '@/middleware/space-id.ts';
import { DEFAULT_TENANT_ID, readTenantId } from '@/middleware/tenant.ts';
import { route } from '../route.ts';
import { closedAmong } from '@/indexer/closed-notes.ts';
import { idsOfOtherPrivateSpaces } from '@/indexer/private-docs.ts';

/** An id holds words of its note: a closed one, and one of another private space, is taken out of every line. Asked once for all lines. */
function openOnly<Line extends { results: string | null }>(lines: Line[], me: string): Line[] {
  const hits = lines.map(({ results }) => (results ? JSON.parse(results) as Array<{ id: unknown }> : []));
  const ids = [...new Set(hits.flat().flatMap(({ id }) => (typeof id === 'string' ? [id] : [])))];
  const leftOut = new Set<unknown>([...closedAmong(sqlite, ids), ...idsOfOtherPrivateSpaces(sqlite, ids, me)]);
  return leftOut.size ? lines.map((line, i) => (line.results ? { ...line, results: JSON.stringify(hits[i]!.filter(({ id }) => !leftOut.has(id))) } : line)) : lines;
}

export default route('GET /api/logs', (app, path) => app.get(path,
  ({ query }) => {
    try {
      const limit = parseInt(query.limit || '20');
      const tenantId = readTenantId(); // no header = the default tenant's log rows only (#3313)
      const lines = db
        .select({
          id: searchLog.id,
          query: searchLog.query,
          type: searchLog.type,
          mode: searchLog.mode,
          results_count: searchLog.resultsCount,
          search_time_ms: searchLog.searchTimeMs,
          created_at: searchLog.createdAt,
          project: searchLog.project,
          results: searchLog.results,
        })
        .from(searchLog)
        .where(tenantId ? eq(searchLog.tenantId, tenantId) : undefined)
        .orderBy(desc(searchLog.createdAt))
        .limit(limit)
        .all()
        .map((row) => ({ ...row, results: readLoggedResults(row.results) }));
      const logs = openOnly(lines, canonicalSpaceId(tenantId ?? DEFAULT_TENANT_ID));
      return { logs, total: logs.length };
    } catch {
      return { logs: [], error: 'Log table not found' };
    }
  },
  {
    query: logsQuery,
    detail: {
      tags: ['files'],
      menu: { group: 'hidden' },
      summary: 'Recent search log entries',
    },
  },
));
