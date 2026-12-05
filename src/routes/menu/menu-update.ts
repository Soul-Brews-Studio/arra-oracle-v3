import { t } from 'elysia';
import { eq } from 'drizzle-orm';
import { db, menuItems } from '../../db/index.ts';
import { menuOwnedWhere } from '../../menu/tenant.ts';
import { route } from '../route.ts';
import { toResponse } from './admin-model.ts';
import { UpdateBody, updatePatch } from './crud-model.ts';
import { parseMenuIdParam } from './ids.ts';

export default route('PUT /api/menu/:id', (app, path) => app.put(path, ({ params, body, set }) => {
  const id = parseMenuIdParam(params.id);
  if (id == null) {
    set.status = 400;
    return { error: 'invalid id' };
  }
  const updated = db.update(menuItems).set(updatePatch(body)).where(menuOwnedWhere(eq(menuItems.id, id))).returning().get();
  if (!updated) {
    set.status = 404;
    return { error: 'not found' };
  }
  return toResponse(updated);
}, { params: t.Object({ id: t.String() }), body: UpdateBody, detail: { tags: ['menu'], summary: 'Update a menu item' } }));
