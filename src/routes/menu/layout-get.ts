/** GET /api/menu/layout: where the Studio draws its menu, sidebar or header (src/menu/chrome-layout.ts). */
import { readLayout } from '@/menu/chrome-layout.ts';
import { route } from '../route.ts';

export default route('GET /api/menu/layout', (app, path) => app.get(path, () => readLayout(), {
  detail: {
    tags: ['menu'],
    menu: { group: 'hidden' },
    summary: 'Studio menu layout: sidebar or header',
  },
}));
