import { t } from 'elysia';
import { route } from '../route.ts';
import { costProviderSchema, costsSnapshot, vectorCostEstimator, type VectorCostsEndpointOptions } from './costs-model.ts';

export default route('POST /api/vector/costs/usage', (app, path, options: VectorCostsEndpointOptions = {}) => {
  const estimator = options.estimator ?? vectorCostEstimator;
  return app.post(path, ({ body, set }) => {
    const event = estimator.record(body);
    set.status = 201;
    return { event, ...costsSnapshot(estimator) };
  }, {
    body: t.Object({
      provider: costProviderSchema,
      inputTokens: t.Number(),
      apiCalls: t.Optional(t.Number()),
      timestamp: t.Optional(t.String()),
    }),
    detail: { tags: ['vector'], summary: 'Record embedding provider usage for live cost tracking' },
  });
});
