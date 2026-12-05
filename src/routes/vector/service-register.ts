import { t } from 'elysia';
import type { RegisteredVectorService } from '../../vector/service-registry.ts';
import { route } from '../route.ts';
import { capabilitySchema, reloadResult, servicesDeps, type VectorServicesApiOptions } from './services-model.ts';

export default route('POST /api/vector/services/register', (app, path, options: VectorServicesApiOptions = {}) => {
  const { registry, afterChange } = servicesDeps(options);
  return app.post(path, async ({ body, set }) => {
    let service: RegisteredVectorService;
    try {
      service = await registry.register(body as RegisteredVectorService);
    } catch (error) {
      set.status = 400;
      return { success: false, error: error instanceof Error ? error.message : String(error) };
    }
    return { success: true, service, ...reloadResult(await afterChange()) };
  }, {
    body: t.Object({
      name: t.String({ minLength: 1 }),
      type: t.Union([t.Literal('builtin'), t.Literal('proxy')]),
      endpoint: t.Optional(t.String()),
      capabilities: t.Optional(capabilitySchema),
    }),
    detail: { tags: ['vector-registry'], summary: 'Register a vector service' },
  });
});
