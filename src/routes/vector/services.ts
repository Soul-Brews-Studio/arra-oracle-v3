/** GET /api/vector/services: list registered vector services with their health. */
import type { HealthStatus } from '../../vector/service-registry.ts';
import { route } from '../route.ts';
import { servicesDeps, type VectorServicesApiOptions } from './services-model.ts';

export default route('GET /api/vector/services', (app, path, options: VectorServicesApiOptions = {}) => {
  const { registry } = servicesDeps(options);
  return app.get(path, async () => {
    const services = await registry.discover();
    const health = await registry.healthCheck();
    const list = services.map((service) => ({
      ...service,
      health: health.get(service.name) ?? ({ status: 'unknown', checkedAt: new Date().toISOString() } as HealthStatus),
    }));
    return { services: list, count: list.length };
  }, {
    detail: { tags: ['vector-registry'], summary: 'List registered vector services' },
  });
});
