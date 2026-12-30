import { getTenantTrace, getTenantTraceChain } from '@/trace/tenant-scope.ts';
import { traceIdParam, chainQuery, parseChainDirection } from './model.ts';
import { route } from '../route.ts';

export default route('GET /api/traces/:id/chain', (app, path) => app.get(path, ({ params, query, set }) => {
  const direction = parseChainDirection(query.direction);
  if (!direction) {
    set.status = 400;
    return { error: 'Invalid direction (up|down|both)' };
  }
  if (!getTenantTrace(params.id)) {
    set.status = 404;
    return { error: 'Trace not found' };
  }
  return getTenantTraceChain(params.id, direction);
}, {
  params: traceIdParam,
  query: chainQuery,
  detail: {
    tags: ['traces'],
    menu: { group: 'hidden' },
    summary: 'Get causal chain for a trace',
  },
}));
