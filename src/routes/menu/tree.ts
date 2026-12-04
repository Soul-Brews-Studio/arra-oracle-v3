import { asc } from 'drizzle-orm';
import { db, menuItems } from '../../db/index.ts';
import { buildTree } from './admin-model.ts';
import { menuVisibleWhere } from '../../menu/tenant.ts';
import { route } from '../route.ts';

export default route('GET /api/menu/tree', (app, path) => app.get(
  path,
  () => {
    const rows = db
      .select()
      .from(menuItems)
      .where(menuVisibleWhere())
      .orderBy(asc(menuItems.position))
      .all();
    return { items: buildTree(rows) };
  },
  {
    detail: {
      tags: ['menu'],
      menu: { group: 'admin', order: 900 },
      summary: 'Menu items as nested tree by parent_id',
    },
  },
));
