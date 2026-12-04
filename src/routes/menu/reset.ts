import { t } from 'elysia';
import { eq } from 'drizzle-orm';
import { db, menuItems } from '../../db/index.ts';
import { menuOwnedWhere } from '../../menu/tenant.ts';
import { parseMenuIdParam } from './ids.ts';
import { route } from '../route.ts';

export default route('POST /api/menu/reset/:id', (app, path) => app.post(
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
    if (row.source !== 'route') {
      set.status = 400;
      return { error: 'only route-sourced items can be reset' };
    }
    const now = new Date();
    const updated = db
      .update(menuItems)
      .set({ touchedAt: null, updatedAt: now })
      .where(menuOwnedWhere(eq(menuItems.id, id)))
      .returning()
      .get();
    return {
      id: updated!.id,
      path: updated!.path,
      touchedAt: updated!.touchedAt,
    };
  },
  {
    params: t.Object({ id: t.String() }),
    detail: {
      tags: ['menu'],
      menu: { group: 'admin', order: 906 },
      summary: 'Clear touchedAt so next boot seed re-applies route defaults',
    },
  },
));
