/** GET /api/vector/fanout/cache: fan-out query cache stats. */
import { route } from '../route.ts';
import { fanoutCacheOf, type FanoutEndpointOptions } from './fanout-model.ts';

export default route('GET /api/vector/fanout/cache', (app, path, options: FanoutEndpointOptions = {}) => {
  const endpointCache = fanoutCacheOf(options);
  return app.get(path, () => ({ cache: endpointCache.stats() }), { detail: { tags: ['vector'], summary: 'Fan-out query cache stats' } });
});
