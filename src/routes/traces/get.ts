import { getTenantTrace, traceTenantOf } from '@/trace/tenant-scope.ts';
import { allSpacesActive } from '@/middleware/tenant.ts';
import { allSpacesDenied } from '@/middleware/all-spaces.ts';
import { traceIdParam } from './model.ts';
import { route } from '../route.ts';

export default route('GET /api/traces/:id', (app, path) => app.get(path, ({ params, set, request }) => {
  const denied = allSpacesActive() ? allSpacesDenied(request.headers) : null;
  if (denied) { set.status = 403; return { success: false, error: denied }; }
  const trace = getTenantTrace(params.id);
  if (!trace) {
    set.status = 404;
    return { error: 'Trace not found' };
  }
  return allSpacesActive() ? { ...trace, tenant: traceTenantOf(trace.traceId) } : trace;
}, {
  params: traceIdParam,
  detail: {
    tags: ['traces'],
    menu: { group: 'hidden' },
    summary: 'Get a single trace',
  },
}));
