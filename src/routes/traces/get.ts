import { getTenantTrace } from '@/trace/tenant-scope.ts';
import { traceIdParam } from './model.ts';
import { route } from '../route.ts';

export default route('GET /api/traces/:id', (app, path) => app.get(path, ({ params, set }) => {
  const trace = getTenantTrace(params.id);
  if (!trace) {
    set.status = 404;
    return { error: 'Trace not found' };
  }
  return trace;
}, {
  params: traceIdParam,
  detail: {
    tags: ['traces'],
    menu: { group: 'hidden' },
    summary: 'Get a single trace',
  },
}));
