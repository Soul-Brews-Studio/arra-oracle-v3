import { route } from '../route.ts';
import { reloadResult } from './services-model.ts';
import { embedderNameParams, embeddersDeps, type EmbeddersApiOptions } from './embedders-model.ts';

export default route('DELETE /api/vector/embedders/:name', (app, path, options: EmbeddersApiOptions = {}) => {
  const { registry, afterChange } = embeddersDeps(options);
  return app.delete(path, async ({ params, set }) => {
    if (!registry.unregister(params.name)) {
      set.status = 404;
      return { success: false, error: `Embedder service not found: ${params.name}` };
    }
    return { success: true, removed: params.name, ...reloadResult(await afterChange()) };
  }, {
    params: embedderNameParams(),
    detail: { tags: ['vector-registry'], summary: 'Unregister one embedding service' },
  });
});
