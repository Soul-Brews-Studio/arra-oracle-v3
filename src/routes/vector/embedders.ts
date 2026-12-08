/** GET /api/vector/embedders: the registered embedding services (no network: use /:name/test to probe one). */
import { route } from '../route.ts';
import { embeddersDeps, type EmbeddersApiOptions } from './embedders-model.ts';

export default route('GET /api/vector/embedders', (app, path, options: EmbeddersApiOptions = {}) => {
  const { registry } = embeddersDeps(options);
  return app.get(path, () => {
    const embedders = registry.list();
    return { embedders, count: embedders.length };
  }, {
    detail: { tags: ['vector-registry'], summary: 'List registered embedding services' },
  });
});
