import { listTenantTraces } from '@/trace/tenant-scope.ts';
import { listQuery, parsePagination, parseTraceStatus, trimmedString } from './model.ts';
import { allSpacesActive } from '@/middleware/tenant.ts';
import { allSpacesDenied } from '@/middleware/all-spaces.ts';
import { route } from '../route.ts';

export default route('GET /api/traces', (app, path) => app.get(path, ({ query, set, request }) => {
  // All spaces (Studio's Everything): the list spans every tenant, each row says which (#3369).
  const denied = allSpacesActive() ? allSpacesDenied(request.headers) : null;
  if (denied) { set.status = 403; return { success: false, error: denied }; }
  const status = parseTraceStatus(query.status);
  if (status === null) {
    set.status = 400;
    return { error: 'Invalid status (raw|reviewed|distilling|distilled)' };
  }
  const page = parsePagination(query);
  if ('error' in page) {
    set.status = 400;
    return { error: page.error };
  }

  return listTenantTraces({
    query: trimmedString(query.query) || undefined,
    status,
    project: trimmedString(query.project) || undefined,
    limit: page.limit,
    offset: page.offset,
  });
}, {
  query: listQuery,
  detail: {
    tags: ['traces'],
    menu: { group: 'main', path: '/traces', order: 50 },
    summary: 'List traces',
  },
}));
