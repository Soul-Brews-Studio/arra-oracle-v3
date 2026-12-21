import { t } from 'elysia';
import { saveSearchTrace, searchHitsToFiles } from '@/trace/from-search.ts';
import { route } from '../route.ts';

export default route('POST /api/traces/from-search', (app, path) => app.post(path, ({ body, set }) => {
  const query = typeof body.query === 'string' ? body.query.trim() : '';
  if (!query || searchHitsToFiles(body.results).length === 0) {
    set.status = 400;
    return { success: false, error: "from-search requires 'query' (non-empty string) and 'results' (at least one with an id)." };
  }
  const result = saveSearchTrace(query, body.results, { project: body.project });
  set.status = 201;
  return { success: true, trace_id: result.traceId, file_count: result.summary.fileCount };
}, {
  body: t.Object({ query: t.String(), results: t.Array(t.Unknown()), project: t.Optional(t.String()) }),
  detail: { tags: ['traces'], menu: { group: 'hidden' }, summary: 'Save search results as a trace' },
}));
