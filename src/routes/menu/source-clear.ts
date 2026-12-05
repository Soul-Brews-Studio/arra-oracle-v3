import { clearMenuGistUrl } from '../../menu/source-store.ts';
import { getMenuSource, reloadMenuConfig } from '../../menu/config.ts';
import { route } from '../route.ts';

export default route('DELETE /api/menu/source', (app, path) => app.delete(
  path,
  async () => {
    clearMenuGistUrl();
    await reloadMenuConfig();
    return getMenuSource();
  },
  {
    detail: {
      tags: ['menu'],
      menu: { group: 'hidden' },
      summary: 'Clear persisted gist URL',
    },
  },
));
