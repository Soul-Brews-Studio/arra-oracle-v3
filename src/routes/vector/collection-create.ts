/** POST /api/vector/collections: create a vector collection config. */
import type { VectorServerConfig } from '../../vector/config.ts';
import { route } from '../route.ts';
import { activeConfig, normalizedCreate, withPrimary } from './config-api-utils.ts';
import { cleanName, collectionConflict, collectionCreateSchema, persistConfig } from './collections-model.ts';

export default route('POST /api/vector/collections', (app, path) => app.post(path, async ({ body, set }) => {
  const name = cleanName(body.name);
  if (typeof name !== 'string') {
    set.status = 400;
    return { success: false, error: name.error };
  }

  const { source, config } = activeConfig();
  if (collectionConflict(config, name)) {
    set.status = 409;
    return { success: false, error: `Vector collection already exists: ${name}` };
  }

  const created = normalizedCreate(name, body);
  if ('error' in created) {
    set.status = 400;
    return { success: false, error: created.error };
  }
  if (collectionConflict(config, created.collection)) {
    set.status = 409;
    return { success: false, error: `Vector collection already exists: ${created.collection}` };
  }

  const nextBase: VectorServerConfig = {
    ...config,
    collections: { ...config.collections, [name]: created },
  };
  const next = created.primary ? withPrimary(nextBase, name) : nextBase;
  const path = await persistConfig(next);
  set.status = 201;
  return { success: true, reloaded: true, source, path, collection: name, config: next };
}, {
  body: collectionCreateSchema,
  detail: { tags: ['vector'], summary: 'Create a vector collection config' },
}));
