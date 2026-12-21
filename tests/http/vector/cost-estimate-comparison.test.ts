import { expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { createApiVersionedFetch } from '@/middleware/api-version.ts';

const models = {
  docs: { collection: 'oracle_docs', model: 'bge-m3', adapter: 'lancedb' as const },
};

test('GET /api/v1/vector/cost-estimate compares remote and local costs', async () => {
  const { default: costEstimateRoute } = await import('@/routes/vector/cost.ts');
  const app = new Elysia().use(costEstimateRoute.with({
    getModels: () => models,
    getCount: async () => 34_822,
    detectProviders: async () => ({
      providers: [
        { type: 'remote', available: true },
        { type: 'ollama', available: true },
      ],
    }),
  }));

  const res = await createApiVersionedFetch((request) => app.handle(request))(
    new Request('http://local/api/v1/vector/cost-estimate?provider=remote&tokensPerDoc=500'),
  );
  const body = await res.json() as {
    formula: string;
    providerEstimates: Record<string, { estimatedUsd: number }>;
    trackingEndpoint: string;
  };

  expect(res.status).toBe(200);
  expect(body.formula).toBe('34,822 docs × ~500 tokens/doc ≈ 17.4M tokens');
  expect(Object.keys(body.providerEstimates)).toEqual(['remote', 'ollama']);
  expect(body.providerEstimates.remote.estimatedUsd).toBe(0); // priced by the service's own provider, not by core
  expect(body.providerEstimates.ollama.estimatedUsd).toBe(0);
  expect(body.trackingEndpoint).toBe('/api/v1/vector/costs');
});
