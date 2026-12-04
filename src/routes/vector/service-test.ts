import { route } from '../route.ts';
import { serviceNameParams, servicesDeps, type VectorServicesApiOptions } from './services-model.ts';

export default route('POST /api/vector/services/:name/test', (app, path, options: VectorServicesApiOptions = {}) => {
  const { registry } = servicesDeps(options);
  return app.post(path, async ({ params, set }) => {
    const services = await registry.discover();
    if (!services.some((service) => service.name === params.name)) {
      set.status = 404;
      return { success: false, error: `Service not found: ${params.name}` };
    }
    const health = await registry.healthCheck();
    const result = health.get(params.name);
    const status = result?.status ?? 'unknown';
    if (status !== 'up') set.status = 503;
    return {
      name: params.name,
      status,
      ...(result || {}),
      success: status === 'up',
    };
  }, {
    params: serviceNameParams(),
    detail: { tags: ['vector-registry'], summary: 'Test one registered vector service' },
  });
});
