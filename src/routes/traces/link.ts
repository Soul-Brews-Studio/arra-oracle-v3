import { linkTenantTraces } from '@/trace/tenant-scope.ts';
import { traceIdParam, linkBody, trimmedString } from './model.ts';
import { route } from '../route.ts';
import { errorForLog } from '@/util/log-text.ts';

export default route('POST /api/traces/:id/link', (app, path) => app.post(path, async ({ params, body, set }) => {
  try {
    const nextId = trimmedString((body as any)?.nextId);
    if (!nextId) {
      set.status = 400;
      return { error: 'Missing nextId in request body' };
    }
    const result = linkTenantTraces(params.id, nextId);
    if (!result.success) {
      set.status = 400;
      return { error: result.message };
    }
    return result;
  } catch (err) {
    console.error('Link traces error:', errorForLog(err));
    set.status = 500;
    return { error: 'Failed to link traces' };
  }
}, {
  params: traceIdParam,
  body: linkBody,
  detail: {
    tags: ['traces'],
    menu: { group: 'hidden' },
    summary: 'Link two traces',
  },
}));
