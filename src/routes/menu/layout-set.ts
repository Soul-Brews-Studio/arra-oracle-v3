/**
 * POST /api/menu/layout: put the Studio menu in the sidebar or the header ({ layout }), or clear the choice
 * ({ reset: true }) so each browser keeps its own pick. Open Studio pages switch on their next load or focus.
 */
import { t } from 'elysia';
import { resetLayout, saveLayout } from '@/menu/chrome-layout.ts';
import { route } from '../route.ts';

export default route('POST /api/menu/layout', (app, path) => app.post(path, ({ body, set }) => {
  if (body.reset === true) return resetLayout();
  const saved = saveLayout(body.layout);
  if ('error' in saved) set.status = 400;
  return saved;
}, {
  body: t.Object({ layout: t.Optional(t.Unknown()), reset: t.Optional(t.Boolean()) }),
  detail: {
    tags: ['menu'],
    menu: { group: 'hidden' },
    summary: 'Set the Studio menu layout (sidebar or header), or clear it',
  },
}));
