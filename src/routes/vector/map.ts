/**
 * GET /api/map — 2D projection of all embeddings.
 *
 */

import { handleMap } from '@/server/vector-handlers.ts';
import { route } from '../route.ts';

export default route('GET /api/map', (app, path) => app.get(path, async ({ set }) => {
  try {
    return await handleMap();
  } catch (e: any) {
    set.status = 500;
    return { error: e.message, documents: [], total: 0 };
  }
}, {
  detail: {
    tags: ['vector'],
    menu: { group: 'tools', path: '/map', order: 20 },
    summary: '2D projection of embeddings',
  },
}));
