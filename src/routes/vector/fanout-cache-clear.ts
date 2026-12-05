/** DELETE /api/vector/fanout/cache: clear the fan-out query cache. */
import { route } from '../route.ts';
import { fanoutCacheOf, type FanoutEndpointOptions } from './fanout-model.ts';

export default route('DELETE /api/vector/fanout/cache', (app, path, options: FanoutEndpointOptions = {}) => {
  const endpointCache = fanoutCacheOf(options);
  return app.delete(path, () => { endpointCache.clear(); return { success: true, cache: endpointCache.stats() }; }, { detail: { tags: ['vector'], summary: 'Clear fan-out query cache' } });
});
