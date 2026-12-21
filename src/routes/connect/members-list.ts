import { listMembers } from '@/connect/store.ts';
import { route } from '../route.ts';
import { adminRefusal, contextOf, fail, publicMember, type ConnectOptions } from './model.ts';

export default route('GET /api/connect/members', (app, path, options: ConnectOptions = {}) => app.get(path, ({ request, set }) => {
  const ctx = contextOf(request, options);
  if (!ctx.ok) return fail(set, ctx.status, ctx.error);
  return adminRefusal(ctx, request, set) ?? { tenant: ctx.tenant, members: listMembers(ctx.tenant).map(publicMember) };
}, {
  detail: { tags: ['connect'], summary: 'Admin: every member token of the current company space (login, name, scope, created, last used, revoked)' },
}));
