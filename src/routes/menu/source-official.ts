import { getOfficialGistUrl } from '../../menu/source-store.ts';
import { route } from '../route.ts';

export default route('GET /api/menu/source/official', (app, path) => app.get(
  path,
  () => ({ url: getOfficialGistUrl() }),
  {
    detail: {
      tags: ['menu'],
      menu: { group: 'hidden' },
      summary: 'Official menu gist URL (from ORACLE_OFFICIAL_MENU_GIST)',
    },
  },
));
