import { blockedLogins } from '@/connect/blocks.ts';
import { listMembers } from '@/connect/store.ts';
import { route } from '../route.ts';
import { adminRefusal, contextOf, fail, publicMember, type ConnectOptions } from './model.ts';

export default route('GET /api/connect/members', (app, path, options: ConnectOptions = {}) => app.get(path, ({ request, set }) => {
  const ctx = contextOf(request, options);
  if (!ctx.ok) return fail(set, ctx.status, ctx.error);
  const refused = adminRefusal(ctx, request, set);
  if (refused) return refused;
  const blocked = blockedLogins(ctx.tenant);
  const isBlocked = new Set(blocked.map((row) => row.login));
  return { tenant: ctx.tenant, members: listMembers(ctx.tenant).map((row) => ({ ...publicMember(row), blocked: isBlocked.has(row.login) })), blocked };
}, {
  detail: { tags: ['connect'], summary: 'Admin: every member token of the current company space (login, name, scope, created, last used, revoked, blocked) and the logins blocked here' },
}));
