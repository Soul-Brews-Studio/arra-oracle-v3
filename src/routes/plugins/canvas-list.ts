import { t } from 'elysia';
import { canvasRegistry, parseCanvasKind } from '../../canvas/registry.ts';
import { route } from '../route.ts';

export default route('GET /api/plugins/canvas', (app, path) => app.get(path, ({ query }) => canvasRegistry(parseCanvasKind(query.kind)), {
  query: t.Object({ kind: t.Optional(t.String()) }),
  detail: { tags: ['plugins'], summary: 'List bundled canvas plugins' },
}));
