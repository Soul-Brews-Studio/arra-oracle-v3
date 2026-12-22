/** POST /api/vector/index/start: trigger a vector reindex for one or all models. */
import { t } from 'elysia';
import { getEmbeddingModels, getVectorStoreConfigByModel } from '@/vector/factory.ts';
import { primaryModelKey } from '@/vector/primary-model.ts';
import { activeTenantId, currentTenantId } from '@/middleware/tenant.ts';
import { privateIndexRefusal } from '@/indexer/private-index-refusal.ts';
import { route } from '../route.ts';
import { proxyVectorIndexer } from './indexer-proxy.ts';
import { indexer, runIndexJob, type StartBody } from './indexer-job.ts';

export default route('POST /api/vector/index/start', (app, path) => app.post(path, async ({ body, set }) => {
  const refused = privateIndexRefusal();
  if (refused) { set.status = 409; return refused; }
  const input = (body ?? {}) as StartBody;
  const remote = await proxyVectorIndexer('start', set, {
    method: 'POST',
    body: JSON.stringify(input),
  });
  if (remote) {
    // The sidecar has no spaces: remember which space this job was started for, so its status goes to that space only (#3388).
    const remoteId = (remote as { jobId?: unknown }).jobId;
    if (typeof remoteId === 'string' && remoteId) indexer.remote = { jobId: remoteId, space: activeTenantId() };
    return remote;
  }

  if (indexer.job.status === 'indexing' || indexer.job.status === 'stopping') {
    set.status = 409;
    return { error: 'Indexing already in progress', job: indexer.job };
  }

  const models = getEmbeddingModels();
  const modelKeys = input.model === 'all'
    ? Object.keys(models)
    : [input.model && models[input.model] ? input.model : primaryModelKey(models)];
  const firstKey = modelKeys[0] ?? primaryModelKey(models);
  const firstStoreConfig = getVectorStoreConfigByModel(firstKey);
  const batchSize = input.batchSize ?? 50;
  const jobId = `vidx-${Date.now()}`;

  indexer.stopRequestedJobId = null;
  indexer.job = {
    jobId,
    model: input.model === 'all' ? 'all' : firstKey,
    models: modelKeys,
    status: 'indexing',
    current: 0,
    total: 0,
    startedAt: Date.now(),
    space: activeTenantId(),
  };

  // Every run writes the shared store; a named space upserts its own documents only (#3388).
  const shared = currentTenantId() === undefined;
  void runIndexJob(jobId, input, modelKeys, batchSize, shared);

  return {
    jobId,
    status: 'started',
    model: indexer.job.model,
    models: modelKeys,
    adapter: firstStoreConfig.type ?? 'lancedb',
    collection: firstStoreConfig.collectionName ?? firstKey,
    batchSize,
    source: input.source ?? 'auto',
  };
}, {
  body: t.Object({
    model: t.Optional(t.String()),
    batchSize: t.Optional(t.Number()),
    source: t.Optional(t.String()),
    repoRoot: t.Optional(t.String()),
  }),
  detail: { tags: ['vector-indexer'], summary: 'Start vector reindexing for a model' },
}));
