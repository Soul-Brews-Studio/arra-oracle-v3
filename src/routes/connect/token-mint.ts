import { t } from 'elysia';
import { db } from '@/db/index.ts';
import { ownPageRefusal } from '@/connect/cross-site.ts';
import { cleanText } from '@/connect/identity.ts';
import { BLOCKED_MESSAGE, isBlocked } from '@/connect/blocks.ts';
import { consumeInvite } from '@/connect/invites.ts';
import { heldScope, mintMemberToken } from '@/connect/store.ts';
import { holdsMasterToken } from '@/middleware/all-spaces.ts';
import { canonicalSpaceId } from '@/middleware/space-id.ts';
import { isPrivateSpace, PRIVATE_SPACE_REFUSAL } from '@/middleware/private-spaces.ts';
import { route } from '../route.ts';
import { contextOf, fail, type ConnectOptions } from './model.ts';

/** ARRA_CONNECT_SPACES (comma list): the spaces a person may join by themselves. Unset = every space (the old rule). An invite or an admin is never limited. */
export function spaceOpen(tenant: string, env: Record<string, string | undefined>): boolean {
  const raw = env.ARRA_CONNECT_SPACES?.trim();
  if (!raw) return true;
  return raw.split(',').map(canonicalSpaceId).filter(Boolean).includes(canonicalSpaceId(tenant)); // one spelling per space (#3388)
}

/** Thrown inside the mint transaction when an invite's space has blocked the caller's login: the rollback leaves the invite unspent. */
class Blocked extends Error {}
/** Thrown inside the mint transaction when an invite names a private space: the rollback leaves the invite unspent (#3374). */
class PrivateSpace extends Error {}
/** Thrown inside the mint transaction when an invite was made under another case of its space id: its token could never be used (#3388). */
class OldSpelling extends Error {}

const slug = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-') /* \p{M}: Thai vowels and tone marks stay (เสี่ยว, not เส-ยว) */.replace(/^-+|-+$/g, '').slice(0, 40) || 'guest';

export default route('POST /api/connect/token', (app, path, options: ConnectOptions = {}) => app.post(path, ({ request, body, set }) => {
  const ctx = contextOf(request, options);
  if (!ctx.ok) return fail(set, ctx.status, ctx.error);
  const code = body?.invite?.trim() ?? '';
  const typed = cleanText(body?.name, 80);
  if (!ctx.identity && !code) return fail(set, 401, 'Not identified. Open this page through Tailscale, or use an invite link from an admin.');
  if (!ctx.identity && !typed) return fail(set, 400, 'Type your name to use an invite.');
  // It ends the token this login has here, and the AI that uses it: a login mints from Studio's own page. An invite code is a credential of its own.
  const refused = code || holdsMasterToken(request.headers, ctx.env) ? null : ownPageRefusal(request);
  if (refused) return fail(set, 403, refused);
  const name = ctx.identity?.name ?? typed;
  if (!code && isPrivateSpace(ctx.tenant)) return fail(set, 403, PRIVATE_SPACE_REFUSAL(ctx.tenant));
  if (!code && !ctx.admin && !spaceOpen(ctx.tenant, ctx.env)) return fail(set, 403, `The space "${ctx.tenant}" is not open to join. Ask an admin for an invite link.`);
  if (!code && isBlocked(ctx.identity!.login, ctx.tenant)) return fail(set, 403, BLOCKED_MESSAGE);
  let minted;
  try { minted = db.transaction((tx) => {
    if (code) {
      const invite = consumeInvite(code, ctx.identity?.login ?? typed, tx);
      if (!invite) return null;
      if (isPrivateSpace(invite.tenantId)) throw new PrivateSpace();
      if (invite.tenantId !== canonicalSpaceId(invite.tenantId)) throw new OldSpelling();
      if (ctx.identity && isBlocked(ctx.identity.login, invite.tenantId, tx)) throw new Blocked();
      const login = ctx.identity?.login ?? `invite:${slug(typed)}-${invite.id.slice(-4)}`;
      return { login, tenant: invite.tenantId, scope: invite.scope, ...mintMemberToken({ login, displayName: name, tenantId: invite.tenantId, scope: invite.scope, createdBy: `invite:${invite.id}` }, tx) };
    }
    const login = ctx.identity!.login;
    const scope = heldScope(login, ctx.tenant, tx);
    return { login, tenant: ctx.tenant, scope, ...mintMemberToken({ login, displayName: name, tenantId: ctx.tenant, scope, createdBy: login }, tx) };
  }); } catch (error) {
    if (error instanceof Blocked) return fail(set, 403, BLOCKED_MESSAGE);
    if (error instanceof PrivateSpace) return fail(set, 403, 'This space is private: it takes no token through Connect.');
    if (error instanceof OldSpelling) return fail(set, 409, 'This invite link was made before a change to space names. It was not used: ask an admin for a new invite link.');
    throw error;
  }
  if (!minted) return fail(set, 401, 'This invite link is not valid: it was used already, it expired, or the code is wrong.');
  return { token: minted.token, id: minted.id, login: minted.login, tenant: minted.tenant, mcpPath: '/mcp', scope: minted.scope };
}, {
  body: t.Optional(t.Object({ invite: t.Optional(t.String()), name: t.Optional(t.String()) })),
  detail: { tags: ['connect'], summary: 'Mint my MCP token for the current company space (shown once; the one I had there is revoked). An invite code stands in for the Tailscale identity. A login an admin removed from the space gets a 403' },
}));
