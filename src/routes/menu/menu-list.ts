import { t } from 'elysia';
import { getMenuConfig } from '@/menu/config.ts';
import { listCustomMenuItems } from '@/menu/custom-store.ts';
import { route } from '../route.ts';
import { buildMenuItems, readApiMenuItemsFromDb } from './menu-items.ts';
import { ScopeSchema, type MenuItem, type Scope } from './model.ts';
import { paginatedMenuResponse, paginatedQuery, queryValue } from './list-paginated.ts';

/** `pluginItems` as a function is read on every request, so a plugin that arrives while the server runs shows (#3154). */
export type MenuListOptions = { pluginItems?: MenuItem[] | (() => MenuItem[]) };

export default route('GET /api/menu', (app, path, options: MenuListOptions = {}) => {
  const pluginItems = options.pluginItems ?? [];
  const pluginItemsNow = () => (typeof pluginItems === 'function' ? pluginItems() : pluginItems);
  return app.get(
    path,
    async ({ query }) => {
      if (paginatedQuery(query)) return paginatedMenuResponse(query);

      const { items, disable } = await getMenuConfig();
      const host = queryValue(query.host);
      const validScopes = ['main', 'sub', 'both'] as const;
      const scope = validScopes.includes(query.scope as Scope) ? (query.scope as Scope) : undefined;
      return {
        items: buildMenuItems(
          readApiMenuItemsFromDb(host, scope),
          { items, disable },
          listCustomMenuItems(),
          pluginItemsNow(),
        ),
      };
    },
    {
      query: t.Object({
        host: t.Optional(t.String()),
        scope: t.Optional(ScopeSchema),
        page: t.Optional(t.String()),
        limit: t.Optional(t.String()),
      }),
      detail: {
        tags: ['menu'],
        menu: { group: 'hidden' },
        summary: 'Aggregated studio navigation or paginated menu_items rows',
      },
    },
  );
});
