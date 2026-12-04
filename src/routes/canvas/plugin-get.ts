import { t } from 'elysia';
import { canvasPluginEntry } from '../../canvas/registry.ts';
import { route } from '../route.ts';

export default route('GET /api/canvas/plugins/:id', (app, path) => app.get(path, ({ params, set }) => {
  const entry = canvasPluginEntry(params.id);
  if (!entry) {
    set.status = 404;
    return { error: 'canvas plugin not found', id: params.id };
  }
  return entry;
}, {
  params: t.Object({ id: t.String({ minLength: 1 }) }),
  detail: { tags: ['canvas'], summary: 'Get one canvas plugin registry entry' },
}));
