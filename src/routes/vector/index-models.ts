/** GET /api/vector/index/models: available embedding models and their collection counts. */
import { route } from '../route.ts';
import { modelsHandler, type VectorModelsEndpointOptions } from './indexer-job.ts';

export default route('GET /api/vector/index/models', (app, path, options: VectorModelsEndpointOptions = {}) => {
  return app.get(path, modelsHandler(options), {
    detail: { tags: ['vector-indexer'], summary: 'Available embedding models and collection counts' },
  });
});
