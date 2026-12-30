import { reloadCachedVectorStores } from '@/vector/factory.ts';
import { configToModels, type VectorServerConfig } from '@/vector/config.ts';
import { selectEmbedderService } from '@/vector/embedder-service-choice.ts';
import { selectQueryEmbedderService } from '@/vector/query-embedder-split.ts';
import { route } from '../route.ts';
import { activeConfig, atomicWriteVectorConfig, normalizedUpdate, providerWarnings, resolveCollection, withPrimary } from './config-api-utils.ts';
import { updateSchema, collectionParams } from './config-model.ts';

export default route('PUT /api/vector/config/:collection', (app, path) => app.put(path, async ({ params, body, set }) => {
  const { embedderService, queryEmbedderService, ...fields } = body;
  const update = normalizedUpdate(fields);
  const picksService = embedderService !== undefined || queryEmbedderService !== undefined;
  if ('error' in update && (!picksService || fields.adapter !== undefined)) { // a wrong adapter is never dropped silently beside a service choice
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
  const changes = 'error' in update ? {} : update;
  try {
    if (embedderService !== undefined) changes.embedder = await selectEmbedderService(key, { ...current, ...changes }, embedderService);
    // after the document side, so one request may set both and the query side is checked against the new one
    if (queryEmbedderService !== undefined) changes.embedder = await selectQueryEmbedderService(key, { ...current, ...changes }, queryEmbedderService);
  } catch (error) {
    set.status = 400;
    return { error: error instanceof Error ? error.message : String(error) };
  }
  const nextBase: VectorServerConfig = {
    ...config,
    collections: { ...config.collections, [key]: { ...current, ...changes } },
  };
  const next = changes.primary ? withPrimary(nextBase, key) : nextBase;
  const path = atomicWriteVectorConfig(next);
  await reloadCachedVectorStores(configToModels(next));
  return { success: true, reloaded: true, source, path, collection: key, config: next, ...providerWarnings(changes.provider) };
}, {
  params: collectionParams(),
  body: updateSchema,
  detail: { tags: ['vector'], summary: 'Update one vector collection config; embedderService picks a registered embedding service, queryEmbedderService one for its queries only' },
}));
