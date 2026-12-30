import { setMemberScope } from '@/connect/store.ts';
import { route } from '../route.ts';
import { adminRefusal, contextOf, fail, ScopeBody, type ConnectOptions } from './model.ts';

export default route('POST /api/connect/members/:id/scope', (app, path, options: ConnectOptions = {}) => app.post(path, ({ request, params, body, set }) => {
  const ctx = contextOf(request, options);
  if (!ctx.ok) return fail(set, ctx.status, ctx.error);
  const refused = adminRefusal(ctx, request, set);
  if (refused) return refused;
  if (!setMemberScope(params.id, ctx.tenant, body.scope)) return fail(set, 404, 'No live token with this id in this space.');
  return { id: params.id, scope: body.scope };
}, {
  body: ScopeBody,
  detail: { tags: ['connect'], summary: 'Admin: switch a member token between read and write' },
}));
