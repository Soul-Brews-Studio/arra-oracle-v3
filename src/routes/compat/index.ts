// The compatibility routes; the routes are one file each and routes.gen.ts lists them, this file lists none. POST /api/send is on the list of what
// runs or sends something (src/server/login-writes.ts), so it asks for a store admin although this version forwards nothing.
import { Elysia } from 'elysia';
import { isRead, storeAdminGate } from '@/server/store-admin-gate.ts';
import routes from './routes.gen.ts';

const SEND = /^\/api\/send\/?$/;

export default new Elysia({ name: 'compat-store-admin-routes' })
  .use(storeAdminGate('compat-send-store-admin', (method, pathname) => !isRead(method) && SEND.test(pathname)))
  .use(routes);
