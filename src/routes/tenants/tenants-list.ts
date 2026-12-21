import { db, tenants } from '@/db/index.ts';
import { isPrivateSpace } from '@/middleware/private-spaces.ts';
import { route } from '../route.ts';
import { ensureDefaultTenant } from './model.ts';

export default route('GET /api/tenants', (app, path) => app.get(path, () => {
  ensureDefaultTenant();
  const data = db.select().from(tenants).all().filter((row) => !isPrivateSpace(row.id)); // a private space is never listed (#3374)
  return { tenants: data, count: data.length };
}, { detail: { tags: ['tenants'], summary: 'List tenants' } }));
