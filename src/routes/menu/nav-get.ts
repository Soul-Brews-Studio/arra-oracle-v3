/** GET /api/menu/nav: the Studio header's menu, sections in the top bar and each one's tabs. The saved menu, or the default. */
import { readNav, withOutline } from '../../menu/nav-store.ts';
import { route } from '../route.ts';

export default route('GET /api/menu/nav', (app, path) => app.get(path, () => withOutline(readNav()), {
  detail: {
    tags: ['menu'],
    menu: { group: 'hidden' },
    summary: 'Studio header menu: sections and their tabs (the saved menu, or the default)',
  },
}));
