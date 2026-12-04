/** POST /api/menu/custom: add (or replace by path) a custom item; merges into GET /api/menu as source:'page' + added:true. */
import { t } from 'elysia';
import { addCustomMenuItem } from '../../menu/custom-store.ts';
import { route } from '../route.ts';

const GroupSchema = t.Union([
  t.Literal('main'),
  t.Literal('tools'),
  t.Literal('hidden'),
  t.Literal('admin'),
]);

export default route('POST /api/menu/custom', (app, path) => app.post(
  path,
  ({ body, set }) => {
    try {
      const result = addCustomMenuItem(body);
      set.status = result.replaced ? 200 : 201;
      return { ...result, item: { ...result.item, added: true } };
    } catch (error) {
      set.status = 400;
      return { error: error instanceof Error ? error.message : String(error) };
    }
  },
  {
    body: t.Object({
      path: t.String({ minLength: 1 }),
      label: t.String({ minLength: 1 }),
      group: t.Optional(GroupSchema),
      order: t.Optional(t.Number()),
      icon: t.Optional(t.String()),
    }),
    detail: {
      tags: ['menu'],
      menu: { group: 'hidden' },
      summary: 'Add or replace a user-added custom menu item',
    },
  },
));
