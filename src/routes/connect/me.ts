import { tokensOfLogin } from '@/connect/store.ts';
import { route } from '../route.ts';
import { contextOf, fail, publicToken, type ConnectOptions } from './model.ts';

export default route('GET /api/connect/me', (app, path, options: ConnectOptions = {}) => app.get(path, ({ request, set }) => {
  const ctx = contextOf(request, options);
  if (!ctx.ok) return fail(set, ctx.status, ctx.error);
  return {
    identity: ctx.identity ? { login: ctx.identity.login, name: ctx.identity.name } : null,
    isAdmin: ctx.admin,
    tenant: ctx.tenant,
    tokens: ctx.identity ? tokensOfLogin(ctx.identity.login, ctx.tenant).map(publicToken) : [],
  };
}, {
  detail: { tags: ['connect'], summary: 'Who am I (from the Tailscale identity headers), the company space, and my own tokens: ids and dates only, never a secret' },
}));
