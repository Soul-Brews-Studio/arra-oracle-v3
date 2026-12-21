import { unblockLogin } from '@/connect/blocks.ts';
import { memberById } from '@/connect/store.ts';
import { route } from '../route.ts';
import { adminRefusal, contextOf, fail, type ConnectOptions } from './model.ts';

/** :id is any token id of the person (a revoked one too): the block is on their login in this space, so Connect works for them again. */
export default route('POST /api/connect/members/:id/unblock', (app, path, options: ConnectOptions = {}) => app.post(path, ({ request, params, set }) => {
  const ctx = contextOf(request, options);
  if (!ctx.ok) return fail(set, ctx.status, ctx.error);
  const refused = adminRefusal(ctx, request, set);
  if (refused) return refused;
  const member = memberById(params.id, ctx.tenant);
  if (!member || !unblockLogin(member.login, ctx.tenant, ctx.identity?.login ?? 'master-token')) return fail(set, 404, 'No blocked person with this id in this space.');
  return { unblocked: true, id: params.id, login: member.login };
}, {
  detail: { tags: ['connect'], summary: 'Admin: unblock the person a member token belongs to, so they may connect to this space again' },
}));
