import { tokensOfLogin } from '@/connect/store.ts';
import { storeAdminDenied } from '@/server/store-admin.ts';
import { route } from '../route.ts';
import { contextOf, fail, publicToken, type ConnectOptions } from './model.ts';

export default route('GET /api/connect/me', (app, path, options: ConnectOptions = {}) => app.get(path, ({ request, set }) => {
  const ctx = contextOf(request, options);
  if (!ctx.ok) return fail(set, ctx.status, ctx.error);
  return {
    identity: ctx.identity ? { login: ctx.identity.login, name: ctx.identity.name } : null,
    isAdmin: ctx.admin,
    // Would a store-wide WRITE from this caller pass (src/server/store-admin.ts)? Asked as a POST with this request's own headers, so a page
    // on another origin (the hosted Studio, the Vite dev port) is told false: its writes are refused as cross-site. Studio shows its admin
    // controls on this alone (#3388). `isAdmin` above says who the caller is, not what this page may do.
    storeAdmin: storeAdminDenied(request, options.env ?? process.env, 'POST') === null,
    tenant: ctx.tenant,
    tokens: ctx.identity ? tokensOfLogin(ctx.identity.login, ctx.tenant).map(publicToken) : [],
  };
}, {
  detail: { tags: ['connect'], summary: 'Who am I (from the Tailscale identity headers), the company space, and my own tokens: ids and dates only, never a secret' },
}));
