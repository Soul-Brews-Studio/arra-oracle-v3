import { t } from 'elysia';
import { route } from '../route.ts';
import { NO_DEPS, type DaemonApiDeps, type IndexingJobRow } from './deps.ts';
import { parseJobsQuery } from './model.ts';

export default route('GET /jobs', (app, path, deps: DaemonApiDeps = NO_DEPS) => app.get(
  path,
  ({ query, set }) => {
    const parsed = parseJobsQuery(query, deps.models);
    if (!parsed.ok) {
      set.status = 400;
      return { error: parsed.error };
    }
    const { status, modelKey, limit } = parsed.value;
    const where: string[] = [];
    const params: Array<string | number> = [];
    if (status) {
      where.push('status = ?');
      params.push(status);
    }
    if (modelKey) {
      where.push('model_key = ?');
      params.push(modelKey);
    }
    const sql = `SELECT id, doc_id, model_key, collection, status, attempts,
                        created_at, claimed_at, finished_at, error
                 FROM indexing_jobs
                 ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
                 ORDER BY created_at DESC
                 LIMIT ?`;
    params.push(limit);
    const rows = deps.db
      .query<IndexingJobRow, typeof params>(sql)
      .all(...params);
    return { jobs: rows, count: rows.length };
  },
  {
    query: t.Object({
      status: t.Optional(t.String()),
      model: t.Optional(t.String()),
      limit: t.Optional(t.String()),
    }),
  },
));
