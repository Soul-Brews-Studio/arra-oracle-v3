/**
 * GET /api/menu/nav: the Studio header's menu, sections in the top bar and each one's tabs. The saved menu, or the
 * default. `chrome` says where the menu is drawn, sidebar or header (GET /api/menu/layout).
 */
import { readLayout } from '@/menu/chrome-layout.ts';
import { readNav, withOutline } from '@/menu/nav-store.ts';
import { route } from '../route.ts';

export default route('GET /api/menu/nav', (app, path) => app.get(path, () => ({ ...withOutline(readNav()), chrome: readLayout() }), {
  detail: {
    tags: ['menu'],
    menu: { group: 'hidden' },
    summary: 'Studio header menu: sections and their tabs (the saved menu, or the default)',
  },
}));
