import { ownPageRefusal } from '@/connect/cross-site.ts';
import { bearerOf } from '@/connect/identity.ts';
import { blockLogin } from '@/connect/blocks.ts';
import { liveMemberOfToken, memberById, revokeMember } from '@/connect/store.ts';
import { db } from '@/db/index.ts';
import { holdsMasterToken } from '@/middleware/all-spaces.ts';
import { route } from '../route.ts';
import { adminRefusal, contextOf, fail, type ConnectOptions } from './model.ts';

export default route('POST /api/connect/members/:id/revoke', (app, path, options: ConnectOptions = {}) => app.post(path, ({ request, params, set }) => {
  const ctx = contextOf(request, options);
  if (!ctx.ok) return fail(set, ctx.status, ctx.error);
  const member = memberById(params.id, ctx.tenant);
  // an admin revokes any token of the space; a person revokes their own, as the Tailscale login or by holding the token (an invite member has no login)
  const held = liveMemberOfToken(bearerOf(request.headers));
  const holdsIt = !!member && held?.id === member.id && held.tenantId.toLowerCase() === ctx.tenant;
  const own = holdsIt || (!!member && !!ctx.identity && member.login === ctx.identity.login);
  if (!own) { const refused = adminRefusal(ctx, request, set); if (refused) return refused; }
  // Their own by login alone: from Studio's own page, as a new token (token-mint.ts), or a script that carries the login along ends the token an AI uses.
  const elsewhere = own && !holdsIt && !holdsMasterToken(request.headers, ctx.env) ? ownPageRefusal(request) : null;
  if (elsewhere) return fail(set, 403, elsewhere);
  if (!member) return fail(set, 404, 'No live token with this id in this space.');
  // an admin removing ANOTHER person also blocks that login here, or they could press Connect again; revoking your own never blocks you
  const blocked = !own;
  const done = db.transaction((tx) => {
    if (!revokeMember(params.id, ctx.tenant, tx)) return false;
    if (blocked) blockLogin(member.login, ctx.tenant, ctx.identity?.login ?? 'master-token', tx);
    return true;
  });
  if (!done) return fail(set, 404, 'No live token with this id in this space.');
  return { revoked: true, id: params.id, blocked };
}, {
  detail: { tags: ['connect'], summary: 'Revoke a member token (admin: any in this space, and the login is blocked here until unblocked; anyone: their own, by login in Studio or by holding the token, never blocked)' },
}));
