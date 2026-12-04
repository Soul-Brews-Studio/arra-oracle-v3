import { route } from '../route.ts';
import { federationProvider, type FederationOptions } from './model.ts';

export default route('GET /api/federation/capabilities', (app, path, options: FederationOptions = {}) => {
  const provider = federationProvider(options);
  return app.get(path, () => ({
    capabilities: provider.capabilities(),
    nodes: provider.listNodes().length,
  }), {
    detail: { tags: ['federation'], summary: 'List active federation capabilities' },
  });
});
