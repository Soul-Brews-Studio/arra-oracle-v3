import { t } from 'elysia';
import { sqlite } from '@/db/index.ts';
import { provenanceOf } from '@/content-types/api.ts';
import { route } from '../route.ts';

export default route('GET /api/documents/:id/provenance', (app, path) => app.get(path, ({ params, set }) => {
  const found = provenanceOf(sqlite, params.id);
  if (!found) { set.status = 404; return { error: `no document "${params.id}"` }; }
  return found;
}, {
  params: t.Object({ id: t.String() }),
  detail: { tags: ['memory'], summary: 'Where a memory came from: the provenance columns, the type and its own field values' },
}));
