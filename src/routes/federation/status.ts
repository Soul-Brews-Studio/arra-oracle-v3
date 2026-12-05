import { route } from '../route.ts';
import { federationProvider, type FederationOptions } from './model.ts';

export default route('GET /api/federation/status', (app, path, options: FederationOptions = {}) => {
  const provider = federationProvider(options);
  return app.get(path, () => provider.status(), {
    detail: { tags: ['federation'], summary: 'Federation capability provider status' },
  });
});
