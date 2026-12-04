/** GET /api/menu/custom: list just the user-added items (they also merge into GET /api/menu). */
import { t } from 'elysia';
import { MenuItemSchema } from './model.ts';
import { withEnvelope } from '../response-envelope.ts';
import { listCustomMenuItems } from '../../menu/custom-store.ts';
import { route } from '../route.ts';

export default route('GET /api/menu/custom', (app, path) => app.get(
  path,
  () => ({ items: listCustomMenuItems().map((i) => ({ ...i, added: true })) }),
  {
    detail: {
      tags: ['menu'],
      menu: { group: 'hidden' },
      summary: 'List user-added custom menu items',
    },
    response: withEnvelope(t.Object({ items: t.Array(MenuItemSchema) })),
  },
));
