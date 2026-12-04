import { route } from '../route.ts';
import { activeConfig, inspectCollection, resolveCollection } from './config-api-utils.ts';
import { collectionParams } from './config-model.ts';

export default route('POST /api/vector/config/:collection/test', (app, path) => app.post(path, async ({ params, set }) => {
  const { config } = activeConfig();
  const resolved = resolveCollection(config, params.collection);
  if (!resolved) {
    set.status = 404;
    return { error: `Unknown vector collection: ${params.collection}` };
  }
  const [key, col] = resolved;
  const health = await inspectCollection(key, col, config, {
    allowMissingLocalIndex: true,
    ignoreGlobalDisabled: true,
  });
  if (!health.ok) set.status = health.status === 'disabled' ? 400 : 503;
  return { success: health.ok, ...health };
}, {
  params: collectionParams(),
  detail: { tags: ['vector'], summary: 'Test one vector collection adapter' },
}));
