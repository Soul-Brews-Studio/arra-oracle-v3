import { route } from '../route.ts';
import { activeConfig } from './config-api-utils.ts';
import { readCollectionHealth, configResponse } from './config-model.ts';

export default route('GET /api/vector/config', (app, path) => app.get(path, async () => {
  const { source, config } = activeConfig();
  return configResponse(source, config, await readCollectionHealth(config));
}, { detail: { tags: ['vector'], summary: 'Vector server config with collection health' } }));
