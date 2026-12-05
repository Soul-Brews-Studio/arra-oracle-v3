import { t } from 'elysia';
import { eq } from 'drizzle-orm';
import { db, menuItems } from '../../db/index.ts';
import { softDeleteWhere } from '../../storage/soft-delete.ts';
import { menuOwnedWhere } from '../../menu/tenant.ts';
import { route } from '../route.ts';
import { parseMenuIdParam } from './ids.ts';

export default route('DELETE /api/menu/:id', (app, path) => app.delete(path, ({ params, set }) => {
  const id = parseMenuIdParam(params.id);
  if (id == null) {
    set.status = 400;
    return { error: 'invalid id' };
  }
  const deletedAt = new Date();
  const updated = softDeleteWhere(db, menuItems, menuOwnedWhere(eq(menuItems.id, id))!, {
    deletedAt,
    set: { enabled: false, touchedAt: deletedAt },
  }).rows[0];
  if (!updated) {
    set.status = 404;
    return { error: 'not found' };
  }
  return { id, deleted: 'soft' as const };
}, { params: t.Object({ id: t.String() }), detail: { tags: ['menu'], summary: 'Timestamp soft-delete a menu item' } }));
