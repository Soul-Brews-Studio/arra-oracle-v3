/** GET /api/vector/status: versioned alias of /api/vector/health. */
import { route } from '../route.ts';
import { createReadHealth, type VectorHealthEndpointOptions } from './health-model.ts';

export default route('GET /api/vector/status', (app, path, options: VectorHealthEndpointOptions = {}) => {
  return app.get(path, createReadHealth(options), {
    detail: {
      tags: ['vector'],
      menu: { group: 'hidden' },
      summary: 'Versioned vector adapter status alias',
    },
  });
});
