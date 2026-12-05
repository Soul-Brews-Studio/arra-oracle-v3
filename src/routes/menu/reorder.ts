import { t } from 'elysia';
import { eq } from 'drizzle-orm';
import { db, menuItems } from '../../db/index.ts';
import { menuOwnedWhere } from '../../menu/tenant.ts';
import { isMenuId } from './ids.ts';
import { route } from '../route.ts';

export default route('POST /api/menu/reorder', (app, path) => app.post(
  path,
  ({ body, set }) => {
    const now = new Date();
    try {
      const ids = db.transaction((tx) => {
        const touched: number[] = [];
        for (const item of body.items) {
          if (!isMenuId(item.id)) throw new Error('invalid id');
          if (item.parentId != null && !isMenuId(item.parentId)) {
            throw new Error('invalid parentId');
          }
          const row = tx
            .update(menuItems)
            .set({
              parentId: item.parentId ?? null,
              position: item.position,
              touchedAt: now,
              updatedAt: now,
            })
            .where(menuOwnedWhere(eq(menuItems.id, item.id)))
            .returning({ id: menuItems.id })
            .get();
          if (!row) {
            throw new Error(`menu item ${item.id} not found`);
          }
          touched.push(row.id);
        }
        return touched;
      });
      return { updated: ids.length, ids };
    } catch (err) {
      set.status = 400;
      return { error: (err as Error).message };
    }
  },
  {
    body: t.Object({
      items: t.Array(
        t.Object({
          id: t.Number(),
          parentId: t.Optional(t.Nullable(t.Number())),
          position: t.Number(),
        }),
      ),
    }),
    detail: {
      tags: ['menu'],
      menu: { group: 'admin', order: 905 },
      summary: 'Bulk reorder in a transaction; any missing id rolls back the batch',
    },
  },
));
