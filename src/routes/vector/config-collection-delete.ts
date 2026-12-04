import { reloadCachedVectorStores } from '../../vector/factory.ts';
import { configToModels } from '../../vector/config.ts';
import { route } from '../route.ts';
import { activeConfig, atomicWriteVectorConfig, resolveCollection, withoutCollection } from './config-api-utils.ts';
import { collectionParams } from './config-model.ts';

export default route('DELETE /api/vector/config/:collection', (app, path) => app.delete(path, async ({ params, set }) => {
  const { source, config } = activeConfig();
  const resolved = resolveCollection(config, params.collection);
  if (!resolved) {
    set.status = 404;
    return { error: `Unknown vector collection: ${params.collection}` };
  }
  const [key] = resolved;
  const next = withoutCollection(config, key);
  const path = atomicWriteVectorConfig(next);
  await reloadCachedVectorStores(configToModels(next));
  return { success: true, reloaded: true, source, path, removed: key, config: next };
}, {
  params: collectionParams(),
  detail: { tags: ['vector'], summary: 'Remove a vector collection config' },
}));
