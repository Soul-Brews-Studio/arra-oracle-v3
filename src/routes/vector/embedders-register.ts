import { reloadResult } from './services-model.ts';
import { route } from '../route.ts';
import { embedderBody, embeddersDeps, type EmbeddersApiOptions } from './embedders-model.ts';

export default route('POST /api/vector/embedders/register', (app, path, options: EmbeddersApiOptions = {}) => {
  const { registry, afterChange } = embeddersDeps(options);
  return app.post(path, async ({ body, set }) => {
    let embedder;
    try {
      embedder = registry.register(body);
    } catch (error) {
      set.status = 400;
      return { success: false, error: error instanceof Error ? error.message : String(error) };
    }
    return { success: true, embedder, ...reloadResult(await afterChange()) };
  }, {
    body: embedderBody,
    detail: { tags: ['vector-registry'], summary: 'Register an embedding service' },
  });
});
