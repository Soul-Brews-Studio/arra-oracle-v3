/** GET /api/vector/export/progress: SSE stream of vector export progress. */
import { t } from 'elysia';
import { getVectorStoreByModel } from '../../vector/factory.ts';
import { route } from '../route.ts';
import { progressStream, resolveExportCollection, type VectorExportDeps } from './export-model.ts';

export default route('GET /api/vector/export/progress', (app, path, deps: VectorExportDeps = {}) => {
  const getStore = deps.getStore ?? getVectorStoreByModel;
  return app.get(
    path,
    ({ query, set }) => {
      const collection = resolveExportCollection(query.collection, deps);
      if (!collection) {
        set.status = 404;
        return { error: `Unknown vector collection: ${query.collection}` };
      }

      return new Response(progressStream(getStore, collection.storeKey), {
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        },
      });
    },
    {
      query: t.Object({ collection: t.Optional(t.String()) }),
      detail: {
        tags: ['vector'],
        summary: 'SSE stream of vector export progress',
      },
    },
  );
});
