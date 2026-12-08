/** Embedder registry API: what its four routes share. A registered service is a name and an endpoint, never a key. */
import { t } from 'elysia';
import { embedderRegistry, type EmbedderRegistry } from '@/vector/embedder-registry.ts';

export interface EmbeddersApiOptions {
  registry?: EmbedderRegistry;
  afterChange?: () => Promise<{ reloaded?: number } | void> | { reloaded?: number } | void;
}

export const embedderNameParams = () => t.Object({ name: t.String({ minLength: 1 }) });

export const embedderBody = t.Object({
  name: t.String({ minLength: 1 }),
  endpoint: t.String({ minLength: 1 }),
  model: t.Optional(t.String()),
  plugin: t.Optional(t.String()),
  enabled: t.Optional(t.Boolean()),
});

/** A changed registry rebuilds the cached stores, so a collection that names the service picks up the change. */
async function defaultAfterChange(): Promise<{ reloaded: number }> {
  const { reloadCachedVectorStores } = await import('@/vector/factory.ts');
  return reloadCachedVectorStores();
}

export function embeddersDeps(options: EmbeddersApiOptions) {
  return {
    registry: options.registry ?? embedderRegistry,
    afterChange: options.afterChange ?? defaultAfterChange,
  };
}
