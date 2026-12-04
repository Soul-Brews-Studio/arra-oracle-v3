import { route } from '../route.ts';
import { costsSnapshot, vectorCostEstimator, type VectorCostsEndpointOptions } from './costs-model.ts';

export default route('GET /api/vector/costs', (app, path, options: VectorCostsEndpointOptions = {}) => {
  const estimator = options.estimator ?? vectorCostEstimator;
  return app.get(path, () => costsSnapshot(estimator), {
    detail: { tags: ['vector'], summary: 'Embedding provider usage costs by time window' },
  });
});
