import { getMenuSource } from '../../menu/config.ts';
import { withEnvelope } from '../response-envelope.ts';
import { route } from '../route.ts';
import { MenuSourceSchema } from './menu.ts';

export default route('GET /api/menu/source', (app, path) => app.get(path, () => getMenuSource(), {
  response: withEnvelope(MenuSourceSchema),
  detail: {
    tags: ['menu'],
    menu: { group: 'hidden' },
    summary: 'Current gist source: url, revision hash, loaded_at, status',
  },
}));
