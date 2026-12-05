import { t } from 'elysia';
import { parseGistUrl } from '../../menu/gist.ts';
import { applyMenuGistUrl } from '../../menu/source-store.ts';
import { getMenuSource, reloadMenuConfig } from '../../menu/config.ts';
import { route } from '../route.ts';

const ModeSchema = t.Union([t.Literal('merge'), t.Literal('override')]);

export default route('POST /api/menu/source', (app, path) => app.post(
  path,
  async ({ body, set }) => {
    const raw = body.url.trim();
    if (!raw) {
      set.status = 400;
      return { error: 'url required' };
    }
    if (!parseGistUrl(raw)) {
      set.status = 400;
      return {
        error: 'invalid gist URL (expected https://gist.github.com/<user>/<id>[/<hash>])',
      };
    }
    await applyMenuGistUrl(raw, body.mode ?? 'merge');
    await reloadMenuConfig();
    return { mode: body.mode ?? 'merge', source: getMenuSource() };
  },
  {
    body: t.Object({ url: t.String(), mode: t.Optional(ModeSchema) }),
    detail: {
      tags: ['menu'],
      menu: { group: 'hidden' },
      summary: 'Set gist URL (modes: merge|override)',
    },
  },
));
