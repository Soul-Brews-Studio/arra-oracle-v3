/**
 * POST /api/menu/nav: save the whole Studio header menu ({ sections }), or go back to the default ({ reset: true }).
 * The menu is checked first (src/menu/studio-nav.ts validateNav); a bad one is refused with 400 and nothing is saved.
 */
import { t } from 'elysia';
import { resetNav, saveNav, withOutline } from '../../menu/nav-store.ts';
import { route } from '../route.ts';

export default route('POST /api/menu/nav', (app, path) => app.post(path, ({ body, set }) => {
  if (body.reset === true) return withOutline(resetNav());
  if (body.sections === undefined) {
    set.status = 400;
    return { error: 'send { sections: [...] } to save a menu, or { reset: true } to go back to the default' };
  }
  const saved = saveNav(body.sections);
  if ('error' in saved) {
    set.status = 400;
    return saved;
  }
  return withOutline(saved);
}, {
  body: t.Object({ sections: t.Optional(t.Unknown()), reset: t.Optional(t.Boolean()) }),
  detail: {
    tags: ['menu'],
    menu: { group: 'hidden' },
    summary: 'Save the Studio header menu, or reset it to the default',
  },
}));
