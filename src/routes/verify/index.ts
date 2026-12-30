// The verify routes behind the store-admin gate: the report names every note file of the server, and POST marks rows. The routes are one
// file each and routes.gen.ts lists them; this file lists none.
import { Elysia } from 'elysia';
import { storeAdminGate } from '@/server/store-admin-gate.ts';
import routes from './routes.gen.ts';

export function createVerifyApi(env?: Record<string, string | undefined>) {
  return new Elysia({ name: 'verify-owner-only' })
    .use(storeAdminGate('verify-store-admin', (_method, pathname) => /^\/api\/verify\/?$/i.test(pathname), env))
    .use(routes);
}

export default createVerifyApi();
