import { t } from 'elysia';
import { createEmbeddingProviderApi } from '../../vector/provider-api.ts';
import { route } from '../route.ts';
import { shouldForceRefresh, type VectorProvidersEndpointOptions } from './providers-model.ts';

export default route('GET /api/vector/providers', (app, path, options: VectorProvidersEndpointOptions = {}) => {
  const api = createEmbeddingProviderApi(options);
  return app.get(path, async ({ query }) => api.detect({ force: shouldForceRefresh(query) }), {
    query: t.Object({
      cached: t.Optional(t.String()),
      force: t.Optional(t.String()),
    }),
    detail: { tags: ['vector'], summary: 'Detected embedding providers and capabilities' },
  });
});
