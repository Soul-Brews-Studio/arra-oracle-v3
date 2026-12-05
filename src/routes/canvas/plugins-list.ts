import { t } from 'elysia';
import { route } from '../route.ts';
import { registryForKind } from './model.ts';

export default route('GET /api/canvas/plugins', (app, path) => app.get(path, ({ query, set }) => registryForKind(query.kind, set), {
  query: t.Object({ kind: t.Optional(t.String()) }),
  detail: { tags: ['canvas'], summary: 'List canvas plugin registry entries' },
}));
