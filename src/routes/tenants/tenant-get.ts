import { t } from 'elysia';
import { eq } from 'drizzle-orm';
import { db, tenants } from '@/db/index.ts';
import { isPrivateSpace } from '@/middleware/private-spaces.ts';
import { route } from '../route.ts';
import { normalizeTenantId } from './model.ts';

export default route('GET /api/tenants/:id', (app, path) => app.get(path, ({ params, set }) => {
  const id = normalizeTenantId(params.id);
  if (!id) {
    set.status = 400;
    return { error: 'Invalid tenant id' };
  }
  const tenant = db.select().from(tenants).where(eq(tenants.id, id)).get();
  if (!tenant || isPrivateSpace(id)) {
    set.status = 404;
    return { error: `Tenant not found: ${id}` };
  }
  return { tenant };
}, { params: t.Object({ id: t.String({ minLength: 1 }) }) }));
