
import { createTenantTrace } from '@/trace/tenant-scope.ts';
import { traceCreateBody } from './model.ts';
import type { CreateTraceInput } from '@/trace/types.ts';
import { route } from '../route.ts';

export default route('POST /api/traces', (app, path) => app.post(path, ({ body, set }) => {
  const input = body as Partial<CreateTraceInput> | null | undefined;
  if (!input || typeof input.query !== 'string' || input.query.trim().length === 0) {
    set.status = 400;
    return {
      success: false,
      error: "oracle_trace requires field 'query' (non-empty string).",
      usage: "POST /api/traces { query: 'what was traced', scope?: 'project'|'cross-project'|'human' }",
    };
  }

  let result;
  try {
    result = createTenantTrace({ ...(input as CreateTraceInput), createdBy: undefined }) // the signature is the server's to set, never the body's;
  } catch (error) {
    set.status = 404;
    return { success: false, error: error instanceof Error ? error.message : String(error) };
  }
  set.status = 201;
  return {
    success: result.success,
    trace_id: result.traceId,
    depth: result.depth,
    summary: {
      file_count: result.summary.fileCount,
      commit_count: result.summary.commitCount,
      issue_count: result.summary.issueCount,
      total_dig_points: result.summary.totalDigPoints,
    },
    message: `Trace logged. Use oracle_trace_get with trace_id="${result.traceId}" to explore dig points.`,
  };
}, {
  body: traceCreateBody,
  detail: {
    tags: ['traces'],
    menu: { group: 'hidden' },
    summary: 'Create a trace log entry',
  },
}));
