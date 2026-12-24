/**
 * POST /api/menu/nav: save the whole Studio header menu ({ sections }), or go back to the default ({ reset: true }).
 * The menu is checked first (src/menu/studio-nav.ts validateNav); a bad one is refused with 400 and nothing is saved.
 * `layout: "sidebar" | "header"` also moves the menu (src/menu/chrome-layout.ts), alone or with sections; it is
 * checked before anything is saved, so a bad layout saves no menu either.
 */
import { t } from 'elysia';
import { isChromeLayout, readLayout, saveLayout } from '@/menu/chrome-layout.ts';
import { readNav, resetNav, saveNav, withOutline } from '@/menu/nav-store.ts';
import { route } from '../route.ts';

export default route('POST /api/menu/nav', (app, path) => app.post(path, ({ body, set }) => {
  if (body.layout !== undefined && !isChromeLayout(body.layout)) {
    set.status = 400;
    return { error: 'layout must be one of: sidebar, header' };
  }
  const answer = (state: ReturnType<typeof readNav>) => {
    if (body.layout !== undefined) saveLayout(body.layout);
    return { ...withOutline(state), chrome: readLayout() };
  };
  if (body.reset === true) return answer(resetNav());
  if (body.sections === undefined) {
    if (body.layout !== undefined) return answer(readNav());
    set.status = 400;
    return { error: 'send { sections: [...] } to save a menu, { reset: true } to go back to the default, or { layout: "sidebar" | "header" }' };
  }
  const saved = saveNav(body.sections);
  if ('error' in saved) {
    set.status = 400;
    return saved;
  }
  return answer(saved);
}, {
  body: t.Object({ sections: t.Optional(t.Unknown()), reset: t.Optional(t.Boolean()), layout: t.Optional(t.Unknown()) }),
  detail: {
    tags: ['menu'],
    menu: { group: 'hidden' },
    summary: 'Save the Studio header menu, or reset it to the default; optionally move it (sidebar or header)',
  },
}));
