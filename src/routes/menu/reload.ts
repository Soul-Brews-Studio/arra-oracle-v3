import { getMenuSource, reloadMenuConfig } from '../../menu/config.ts';
import { withEnvelope } from '../response-envelope.ts';
import { route } from '../route.ts';
import { MenuSourceSchema } from './menu.ts';

export default route('POST /api/menu/reload', (app, path) => app.post(
  path,
  async () => {
    await reloadMenuConfig();
    return getMenuSource();
  },
  {
    response: withEnvelope(MenuSourceSchema),
    detail: {
      tags: ['menu'],
      menu: { group: 'hidden' },
      summary: 'Force refetch of gist menu source, bypassing cache',
    },
  },
));
