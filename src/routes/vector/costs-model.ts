import { t } from 'elysia';
import { CostEstimator } from '@/vector/cost-estimator.ts';

export interface VectorCostsEndpointOptions {
  estimator?: CostEstimator;
}

export const vectorCostEstimator = new CostEstimator();

export const costProviderSchema = t.Union([
  t.Literal('ollama'),
  t.Literal('local'),
  t.Literal('remote'),
]);

/** The cost snapshot both /api/vector/costs routes return. */
export function costsSnapshot(estimator: CostEstimator) {
  return {
    breakdown: estimator.getBreakdown(),
    rates: estimator.getRates(),
    usage: estimator.getUsage(),
  };
}
