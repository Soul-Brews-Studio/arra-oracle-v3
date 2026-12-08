import { route } from '../route.ts';
import { embedderNameParams, embeddersDeps, type EmbeddersApiOptions } from './embedders-model.ts';

export default route('POST /api/vector/embedders/:name/test', (app, path, options: EmbeddersApiOptions = {}) => {
  const { registry } = embeddersDeps(options);
  return app.post(path, async ({ params, set }) => {
    if (!registry.get(params.name)) {
      set.status = 404;
      return { success: false, error: `Embedder service not found: ${params.name}` };
    }
    const result = await registry.test(params.name);
    if (!result.embedOk) set.status = 503;
    return { ...result, success: result.embedOk };
  }, {
    params: embedderNameParams(),
    detail: { tags: ['vector-registry'], summary: 'Test one embedding service: /health, /info and a probe embed' },
  });
});
