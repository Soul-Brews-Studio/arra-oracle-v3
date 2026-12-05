import { reloadCachedVectorStores } from '../../vector/factory.ts';
import { configToModels, type VectorServerConfig } from '../../vector/config.ts';
import { route } from '../route.ts';
import { activeConfig, atomicWriteVectorConfig, normalizedUpdate, resolveCollection, withPrimary } from './config-api-utils.ts';
import { updateSchema, collectionParams } from './config-model.ts';

export default route('PUT /api/vector/config/:collection', (app, path) => app.put(path, async ({ params, body, set }) => {
  const update = normalizedUpdate(body);
  if ('error' in update) {
    set.status = 400;
    return { error: update.error };
  }
  const { source, config } = activeConfig();
  const resolved = resolveCollection(config, params.collection);
  if (!resolved) {
    set.status = 404;
    return { error: `Unknown vector collection: ${params.collection}` };
  }
  const [key, current] = resolved;
  const nextBase: VectorServerConfig = {
    ...config,
    collections: { ...config.collections, [key]: { ...current, ...update } },
  };
  const next = update.primary ? withPrimary(nextBase, key) : nextBase;
  const path = atomicWriteVectorConfig(next);
  await reloadCachedVectorStores(configToModels(next));
  return { success: true, reloaded: true, source, path, collection: key, config: next };
}, {
  params: collectionParams(),
  body: updateSchema,
  detail: { tags: ['vector'], summary: 'Update one vector collection config' },
}));
