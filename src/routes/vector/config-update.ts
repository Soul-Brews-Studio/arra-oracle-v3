import { reloadCachedVectorStores } from '../../vector/factory.ts';
import { applyVectorConfigUpdate, configToModels, type VectorConfigUpdate, type VectorServerConfig } from '../../vector/config.ts';
import { route } from '../route.ts';
import { activeConfig, atomicWriteVectorConfig } from './config-api-utils.ts';
import { configPatchKeys, configPatchSchema, readCollectionHealth, configResponse } from './config-model.ts';

export default route('PATCH /api/vector/config', (app, path) => app.patch(path, async ({ body, set }) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    set.status = 422;
    return { error: 'Vector config patch body must be an object' };
  }
  const unknownKeys = Object.keys(body).filter((key) => !configPatchKeys.has(key));
  if (unknownKeys.length) {
    set.status = 422;
    return { error: `Unknown vector config patch field: ${unknownKeys[0]}` };
  }
  const { config } = activeConfig();
  const patch = body as Partial<VectorServerConfig> & VectorConfigUpdate;
  const next = patch.engine !== undefined || patch.vectorProxyUrl !== undefined
    ? applyVectorConfigUpdate(config, patch)
    : { ...config, ...patch };
  const path = atomicWriteVectorConfig(next);
  await reloadCachedVectorStores(configToModels(next));
  const collections = await readCollectionHealth(next);
  return { success: true, reloaded: true, path, ...configResponse('file', next, collections) };
}, {
  body: configPatchSchema,
  detail: { tags: ['vector'], summary: 'Patch vector config and hot-reload adapters' },
}));
