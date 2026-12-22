import { desc, eq } from 'drizzle-orm';
import { db, searchLog } from '@/db/index.ts';
import { logsQuery } from './model.ts';
import { readLoggedResults } from '@/server/search-log-results.ts';
import { readTenantId } from '@/middleware/tenant.ts';
import { route } from '../route.ts';

export default route('GET /api/logs', (app, path) => app.get(path,
  ({ query }) => {
    try {
      const limit = parseInt(query.limit || '20');
      const tenantId = readTenantId(); // no header = the default tenant's log rows only (#3313)
      const logs = db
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
