/** What the /api/vector/fanout routes share: the query cache, config and backend resolution. */
import { sqlite } from '../../db/index.ts';
import { attachSupersedeStatus, supersedeWarnings } from '../../search/supersede-status.ts';
import type { EmbeddingModelConfig } from '../../vector/factory.ts';
import type { FanoutStrategy } from '../../vector/fanout-query.ts';
import { loadVectorConfig } from '../../vector/config.ts';
import { QueryCache } from '../../vector/query-cache.ts';
import type { VectorStoreAdapter } from '../../vector/types.ts';

export const fanoutCache = new QueryCache<unknown>();

export interface FanoutEndpointOptions {
  getFanoutConfig?: () => FanoutRouteConfig | undefined;
  getModels?: () => Record<string, EmbeddingModelConfig>;
  getStore?: (key: string, models: Record<string, EmbeddingModelConfig>) => Promise<Pick<VectorStoreAdapter, 'query'>>;
  cache?: QueryCache<unknown>;
}

export interface FanoutRouteConfig {
  fanout?: string[];
  strategy?: FanoutStrategy;
}

export function sanitize(q: string): string {
  return q.replace(/<[^>]*>/g, '').replace(/[\x00-\x1f]/g, '').trim();
}

export function activeFanoutConfig(): FanoutRouteConfig | undefined {
  return (loadVectorConfig() as { fanout?: FanoutRouteConfig } | null)?.fanout;
}

export function resolveStrategy(raw: string | undefined, configured?: FanoutStrategy): FanoutStrategy {
  return raw === 'merge' ? 'merge' : configured ?? 'merge';
}

export function withSupersedeStatus(result: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(result.results)) return result;
  const results = result.results.map((item) => ({ ...(item as Record<string, unknown>) }));
  attachSupersedeStatus(sqlite, results);
  const warnings = supersedeWarnings(results);
  return { ...result, results, ...(warnings.length ? { warnings } : {}) };
}

export function requestedBackends(
  raw: string | undefined,
  models: Record<string, EmbeddingModelConfig>,
  configured: string[] | undefined,
): string[] {
  const selectors = (raw ? raw.split(',') : configured ?? Object.keys(models))
    .map((item) => item.trim())
    .filter(Boolean);
  const resolved: string[] = [];
  for (const selector of selectors) {
    if (models[selector]) resolved.push(selector);
    else resolved.push(...Object.entries(models)
      .filter(([, model]) => model.adapter === selector || model.collection === selector)
      .map(([key]) => key));
  }
  return resolved.filter((item, index) => resolved.indexOf(item) === index);
}

/** The cache a fan-out route reads: the one the options give, else the shared one. */
export function fanoutCacheOf(options: FanoutEndpointOptions): QueryCache<unknown> {
  return options.cache ?? fanoutCache;
}
