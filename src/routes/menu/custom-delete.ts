/** DELETE /api/menu/custom/:path: remove a custom item (path URL-encoded). */
import { removeCustomMenuItem } from '../../menu/custom-store.ts';
import { route } from '../route.ts';

export default route('DELETE /api/menu/custom/*', (app, path) => app.delete(
  path,
  ({ params, set }) => {
    const raw = (params as { '*': string })['*'] ?? '';
    const decoded = decodeURIComponent(raw);
    const result = removeCustomMenuItem(decoded);
    if (!result.removed) set.status = 404;
    return result;
  },
  {
    detail: {
      tags: ['menu'],
      menu: { group: 'hidden' },
      summary: 'Remove a user-added custom menu item by path',
    },
  },
));
