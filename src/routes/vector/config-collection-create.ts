import { reloadCachedVectorStores } from '@/vector/factory.ts';
import { configToModels, type VectorServerConfig } from '@/vector/config.ts';
import { route } from '../route.ts';
import { activeConfig, atomicWriteVectorConfig, normalizedCreate, providerWarnings, withPrimary } from './config-api-utils.ts';
import { createSchema, collectionParams } from './config-model.ts';

export default route('POST /api/vector/config/:collection', (app, path) => app.post(path, async ({ params, body, set }) => {
  const { source, config } = activeConfig();
  if (config.collections[params.collection]) {
    set.status = 409;
    return { error: `Vector collection already exists: ${params.collection}` };
  }
  const created = normalizedCreate(params.collection, body);
  if ('error' in created) {
    set.status = 400;
    return { error: created.error };
  }
  const nextBase: VectorServerConfig = {
    ...config,
    collections: { ...config.collections, [params.collection]: created },
  };
  const next = created.primary ? withPrimary(nextBase, params.collection) : nextBase;
  const path = atomicWriteVectorConfig(next);
  await reloadCachedVectorStores(configToModels(next));
  return { success: true, reloaded: true, source, path, collection: params.collection, config: next, ...providerWarnings(created.provider) };
}, {
  params: collectionParams(),
  body: createSchema,
  detail: { tags: ['vector'], summary: 'Add a vector collection config' },
}));
