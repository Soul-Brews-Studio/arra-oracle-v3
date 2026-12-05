/** GET /api/vector/models: versioned alias of /api/vector/index/models. */
import { route } from '../route.ts';
import { modelsHandler, type VectorModelsEndpointOptions } from './indexer-job.ts';

export default route('GET /api/vector/models', (app, path, options: VectorModelsEndpointOptions = {}) => {
  return app.get(path, modelsHandler(options), {
    detail: { tags: ['vector-indexer'], summary: 'Versioned vector model registry alias' },
  });
});
