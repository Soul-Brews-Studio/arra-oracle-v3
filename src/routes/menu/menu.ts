/**
 * /api/menu helpers — studio navigation, seeded from `detail.menu` on
 * mounted routes and persisted in the `menu_items` table.
 *
 * Flow:
 *   1. Boot-time seeder (src/db/seeders/menu-seeder.ts) upserts route-declared
 *      items into DB, preserving user-edited rows (`touchedAt != null`).
 *   2. GET /api/menu (menu-list.ts) reads `menu_items` via Drizzle, merges frontend pages,
 *      gist extras, and custom items — preserving /api/menu response shape.
 */

import { t } from 'elysia';
import { MenuItemSchema, type MenuItem } from './model.ts';

export type MenuExtras = {
  items?: MenuItem[];
  disable?: Iterable<string>;
};

export const MenuSourceSchema = t.Object({
  url: t.Nullable(t.String()),
  hash: t.Nullable(t.String()),
  loaded_at: t.Nullable(t.Number()),
  status: t.Union([
    t.Literal('ok'),
    t.Literal('stale'),
    t.Literal('error'),
    t.Literal('none'),
  ]),
});

export { MenuItemSchema };
export { menuItemsFromUnifiedPlugins } from './unified-plugin-menu.ts';
export {
  API_TO_STUDIO,
  buildMenuItems,
  hostMatches,
  menuItemsFromRoutes,
  readApiMenuItemsFromDb,
  scopeMatches,
} from './menu-items.ts';
