/** GET /api/vector/health: vector adapter liveness probe (see health-model.ts). */
import { route } from '../route.ts';
import { createReadHealth, type VectorHealthEndpointOptions } from './health-model.ts';

export default route('GET /api/vector/health', (app, path, options: VectorHealthEndpointOptions = {}) => {
  return app.get(path, createReadHealth(options), {
    detail: {
      tags: ['vector'],
      menu: { group: 'hidden' },
      summary: 'Vector adapter liveness check',
    },
  });
});
