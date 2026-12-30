// The compatibility routes; the routes are one file each and routes.gen.ts lists them, this file lists none. A write asks for a store admin, also
// POST /api/send, which forwards nothing here; POST /api/capture is open.
import { Elysia } from 'elysia';
import { isRead, storeAdminGate } from '@/server/store-admin-gate.ts';
import routes from './routes.gen.ts';

const COMPAT = /^\/api\/(v1\/)?(send|capture|sessions)(\/|$)/;
const OPEN = /^POST \/api\/(v1\/)?capture\/?$/i;
export const needsCompatAdmin = (method: string, pathname: string): boolean => !isRead(method) && COMPAT.test(pathname) && !OPEN.test(`${method} ${pathname}`);

export default new Elysia({ name: 'compat-store-admin-routes' })
  .use(storeAdminGate('compat-store-admin', needsCompatAdmin))
  .use(routes);
