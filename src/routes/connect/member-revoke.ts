import { bearerOf } from '@/connect/identity.ts';
import { liveMemberOfToken, memberById, revokeMember } from '@/connect/store.ts';
import { route } from '../route.ts';
import { adminRefusal, contextOf, fail, type ConnectOptions } from './model.ts';

export default route('POST /api/connect/members/:id/revoke', (app, path, options: ConnectOptions = {}) => app.post(path, ({ request, params, set }) => {
  const ctx = contextOf(request, options);
  if (!ctx.ok) return fail(set, ctx.status, ctx.error);
  const member = memberById(params.id, ctx.tenant);
  // an admin revokes any token of the space; a person revokes their own, as the Tailscale login or by holding the token (an invite member has no login)
  const held = liveMemberOfToken(bearerOf(request.headers));
  const own = !!member && ((!!ctx.identity && member.login === ctx.identity.login) || (held?.id === member.id && held.tenantId === ctx.tenant));
  if (!own) { const refused = adminRefusal(ctx, request, set); if (refused) return refused; }
  if (!member || !revokeMember(params.id, ctx.tenant)) return fail(set, 404, 'No live token with this id in this space.');
  return { revoked: true, id: params.id };
}, {
  detail: { tags: ['connect'], summary: 'Revoke a member token (admin: any in this space; anyone: their own, by login or by holding the token)' },
}));
