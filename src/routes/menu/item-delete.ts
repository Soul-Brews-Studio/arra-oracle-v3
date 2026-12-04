import { t } from 'elysia';
import { eq } from 'drizzle-orm';
import { db, menuItems } from '../../db/index.ts';
import { softDeleteWhere } from '../../storage/soft-delete.ts';
import { menuOwnedWhere } from '../../menu/tenant.ts';
import { parseMenuIdParam } from './ids.ts';
import { route } from '../route.ts';

export default route('DELETE /api/menu/items/:id', (app, path) => app.delete(
  path,
  ({ params, set }) => {
    const id = parseMenuIdParam(params.id);
    if (id == null) {
      set.status = 400;
      return { error: 'invalid id' };
    }
    const row = db.select().from(menuItems).where(menuOwnedWhere(eq(menuItems.id, id))).get();
    if (!row) {
      set.status = 404;
      return { error: 'not found' };
    }
    if (row.source === 'custom') {
      db.delete(menuItems).where(menuOwnedWhere(eq(menuItems.id, id))).run();
      return { id, deleted: 'hard' as const };
    }
    const deletedAt = new Date();
    softDeleteWhere(db, menuItems, menuOwnedWhere(eq(menuItems.id, id))!, {
      deletedAt,
      set: { enabled: false, touchedAt: deletedAt },
    });
    return { id, deleted: 'soft' as const };
  },
  {
    params: t.Object({ id: t.String() }),
    detail: {
      tags: ['menu'],
      menu: { group: 'admin', order: 904 },
      summary: 'Hard-delete custom items; timestamp soft-delete route rows',
    },
  },
));
