import { reloadCachedVectorStores } from '../../vector/factory.ts';
import { configToModels } from '../../vector/config.ts';
import { route } from '../route.ts';
import { activeConfig } from './config-api-utils.ts';

export default route('POST /api/vector/config/reload', (app, path) => app.post(path, async () => {
  const { source, config } = activeConfig();
  await reloadCachedVectorStores(configToModels(config));
  return { success: true, reloaded: true, source, config };
}, { detail: { tags: ['vector'], summary: 'Reload vector config and reconnect cached vector stores' } }));
