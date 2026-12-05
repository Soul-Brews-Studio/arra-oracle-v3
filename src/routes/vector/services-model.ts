/** Vector service registry API: what its routes share. */
import { t } from 'elysia';
import { vectorServiceRegistry, type VectorServiceRegistryClient } from '../../vector/service-registry.ts';

export interface VectorServicesApiOptions {
  registry?: VectorServiceRegistryClient;
  afterChange?: () => Promise<{ reloaded?: number } | void> | { reloaded?: number } | void;
}

export const capabilitySchema = t.Record(t.String(), t.Unknown());
export const serviceNameParams = () => t.Object({ name: t.String({ minLength: 1 }) });

async function defaultAfterChange(): Promise<{ reloaded: number }> {
  const { reloadCachedVectorStores } = await import('../../vector/factory.ts');
  return reloadCachedVectorStores();
}

export function servicesDeps(options: VectorServicesApiOptions) {
  return {
    registry: options.registry ?? vectorServiceRegistry,
    afterChange: options.afterChange ?? defaultAfterChange,
  };
}

export function reloadResult(result: { reloaded?: number } | void): { reloaded?: number } {
  return typeof result?.reloaded === 'number' ? { reloaded: result.reloaded } : {};
}
