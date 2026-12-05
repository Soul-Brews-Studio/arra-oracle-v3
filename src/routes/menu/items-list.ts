import { asc } from 'drizzle-orm';
import { db, menuItems } from '../../db/index.ts';
import { toResponse } from './admin-model.ts';
import { menuVisibleWhere } from '../../menu/tenant.ts';
import { route } from '../route.ts';

export default route('GET /api/menu/items', (app, path) => app.get(
  path,
  () => {
    const rows = db
      .select()
      .from(menuItems)
      .where(menuVisibleWhere())
      .orderBy(asc(menuItems.groupKey), asc(menuItems.position))
      .all();
    return { items: rows.map(toResponse) };
  },
  {
    detail: {
      tags: ['menu'],
      menu: { group: 'admin', order: 901 },
      summary: 'Admin list of all menu_items rows (all DB fields)',
    },
  },
));
