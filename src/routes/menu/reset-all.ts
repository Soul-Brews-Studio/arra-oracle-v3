import { resetAllMenu } from '../../menu/source-store.ts';
import { getMenuSource, reloadMenuConfig } from '../../menu/config.ts';
import { route } from '../route.ts';

export default route('POST /api/menu/reset-all', (app, path) => app.post(
  path,
  async () => {
    const result = resetAllMenu();
    await reloadMenuConfig();
    return { ...result, source: getMenuSource() };
  },
  {
    detail: {
      tags: ['menu'],
      menu: { group: 'hidden' },
      summary: 'Reset all menu state — clear touchedAt on routes, drop custom items',
    },
  },
));
