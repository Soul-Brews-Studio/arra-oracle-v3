import { t } from 'elysia';
import { route } from '../route.ts';
import { registryForKind } from './model.ts';

export default route('GET /api/canvas/registry', (app, path) => app.get(path, ({ query, set }) => registryForKind(query.kind, set), {
  query: t.Object({ kind: t.Optional(t.String()) }),
  detail: { tags: ['canvas'], summary: 'Canvas standalone registry manifest' },
}));
