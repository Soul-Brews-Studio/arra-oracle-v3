import { t } from 'elysia';
import { createInvite } from '@/connect/invites.ts';
import { isPrivateSpace, PRIVATE_SPACE_REFUSAL } from '@/middleware/private-spaces.ts';
import { route } from '../route.ts';
import { adminRefusal, contextOf, fail, type ConnectOptions } from './model.ts';

export default route('POST /api/connect/invites', (app, path, options: ConnectOptions = {}) => app.post(path, ({ request, body, set }) => {
  const ctx = contextOf(request, options);
  if (!ctx.ok) return fail(set, ctx.status, ctx.error);
  const refused = adminRefusal(ctx, request, set);
  if (refused) return refused;
  if (isPrivateSpace(ctx.tenant)) return fail(set, 403, PRIVATE_SPACE_REFUSAL(ctx.tenant));
  const scope = body?.scope ?? 'read';
  const invite = createInvite({ tenantId: ctx.tenant, scope, createdBy: ctx.identity?.login ?? 'master-token', days: body?.days });
  return { code: invite.code, url: `/connect?invite=${invite.code}`, scope, tenant: ctx.tenant, expiresAt: invite.expiresAt };
}, {
  body: t.Optional(t.Object({ scope: t.Optional(t.Union([t.Literal('read'), t.Literal('write')])), days: t.Optional(t.Number({ minimum: 1, maximum: 90 })) })),
  detail: { tags: ['connect'], summary: 'Admin: a one-time invite link for a person the Tailscale headers do not reach (scope read by default, 7 days by default)' },
}));
