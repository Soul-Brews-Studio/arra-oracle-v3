import { route } from '../route.ts';
import { reloadResult, serviceNameParams, servicesDeps, type VectorServicesApiOptions } from './services-model.ts';

export default route('DELETE /api/vector/services/:name', (app, path, options: VectorServicesApiOptions = {}) => {
  const { registry, afterChange } = servicesDeps(options);
  return app.delete(path, async ({ params, set }) => {
    const removed = await registry.unregister(params.name);
    if (!removed) {
      set.status = 404;
      return { success: false, error: `Service not found: ${params.name}` };
    }
    return { success: true, removed: params.name, ...reloadResult(await afterChange()) };
  }, {
    params: serviceNameParams(),
    detail: { tags: ['vector-registry'], summary: 'Unregister one vector service' },
  });
});
