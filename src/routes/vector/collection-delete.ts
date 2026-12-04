/** DELETE /api/vector/collections/:name: delete a vector collection config. */
import { route } from '../route.ts';
import { activeConfig, resolveCollection, withoutCollection } from './config-api-utils.ts';
import { collectionNameParams, persistConfig } from './collections-model.ts';

export default route('DELETE /api/vector/collections/:name', (app, path) => app.delete(path, async ({ params, set }) => {
  const { source, config } = activeConfig();
  const resolved = resolveCollection(config, params.name);
  if (!resolved) {
    set.status = 404;
    return { success: false, error: `Vector collection not found: ${params.name}` };
  }

  const [key] = resolved;
  const next = withoutCollection(config, key);
  const path = await persistConfig(next);
  return { success: true, reloaded: true, source, path, removed: key, config: next };
}, {
  params: collectionNameParams(),
  detail: { tags: ['vector'], summary: 'Delete a vector collection config' },
}));
