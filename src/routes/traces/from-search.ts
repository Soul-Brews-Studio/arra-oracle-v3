import { t } from 'elysia';
import { MAX_TRACE_HITS, saveSearchTrace, SearchTraceRefused } from '@/trace/from-search.ts';
import { route } from '../route.ts';

/**
 * The Studio "Save as trace" button, and oracle_search trace:true in HTTP-proxy mode. The trace records what the
 * caller says the search returned: ids are not checked against oracle_documents. At most MAX_TRACE_HITS results.
 */
export default route('POST /api/traces/from-search', (app, path) => app.post(path, ({ body, set }) => {
  try {
    const result = saveSearchTrace(body.query, body.results, { project: body.project, sessionId: body.sessionId });
    set.status = 201;
    return { success: true, trace_id: result.traceId, file_count: result.summary.fileCount };
  } catch (error) {
    if (!(error instanceof SearchTraceRefused)) throw error;
    set.status = 400;
    return { success: false, error: error.message };
  }
}, {
  body: t.Object({
    query: t.String(),
    results: t.Array(t.Unknown(), { maxItems: MAX_TRACE_HITS }),
    project: t.Optional(t.String()),
    sessionId: t.Optional(t.String()),
  }),
  detail: { tags: ['traces'], menu: { group: 'hidden' }, summary: 'Save search results as a trace' },
}));
