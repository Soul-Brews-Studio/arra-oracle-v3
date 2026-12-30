import { foundPaths, resolveDocIds } from '@/trace/doc-ids.ts';
import { getTenantTrace } from '@/trace/tenant-scope.ts';
import { traceIdParam } from './model.ts';
import { route } from '../route.ts';

/** The document id of each path the trace found, so Studio can link /doc/<id> instead of a Search (#3369). */
export default route('GET /api/traces/:id/doc-ids', (app, path) => app.get(path, ({ params, set }) => {
  const trace = getTenantTrace(params.id);
  if (!trace) {
    set.status = 404;
    return { error: 'Trace not found' };
  }
  return { ids: resolveDocIds(foundPaths(trace)) };
}, {
  params: traceIdParam,
  detail: {
    tags: ['traces'],
    menu: { group: 'hidden' },
    summary: 'Document ids of the files a trace found',
  },
}));
