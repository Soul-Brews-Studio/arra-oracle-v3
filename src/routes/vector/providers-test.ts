import { t } from 'elysia';
import { createEmbeddingProviderApi, type ProviderTestRequest } from '@/vector/provider-api.ts';
import { route } from '../route.ts';
import { embeddingProviderSchema, probedProviderSchema, type VectorProvidersEndpointOptions } from './providers-model.ts';

export default route('POST /api/vector/providers/test', (app, path, options: VectorProvidersEndpointOptions = {}) => {
  const api = createEmbeddingProviderApi(options);
  return app.post(path, async ({ body, set }) => {
    const result = await api.test(body as ProviderTestRequest);
    if (!result.success) set.status = 503;
    return result;
  }, {
    body: t.Object({
      provider: probedProviderSchema,
      model: t.Optional(t.String()),
      url: t.Optional(t.String()),
      dimensions: t.Optional(t.Number()),
      text: t.Optional(t.String()),
      fallback: t.Optional(embeddingProviderSchema),
      fallbackChain: t.Optional(t.Array(embeddingProviderSchema)),
    }),
    detail: { tags: ['vector'], summary: 'Test one embedding provider configuration' },
  });
});
