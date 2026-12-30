import { getTenantTrace, getTenantTraceLinkedChain } from '@/trace/tenant-scope.ts';
import { traceIdParam } from './model.ts';
import { route } from '../route.ts';
import { errorForLog } from '@/util/log-text.ts';

export default route('GET /api/traces/:id/linked-chain', (app, path) => app.get(path, async ({ params, set }) => {
  try {
    if (!getTenantTrace(params.id)) {
      set.status = 404;
      return { error: 'Trace not found' };
    }
    return getTenantTraceLinkedChain(params.id);
  } catch (err) {
    console.error('Get linked chain error:', errorForLog(err));
    set.status = 500;
    return { error: 'Failed to get linked chain' };
  }
}, {
  params: traceIdParam,
  detail: {
    tags: ['traces'],
    menu: { group: 'hidden' },
    summary: 'Walk explicit trace link graph',
  },
}));
