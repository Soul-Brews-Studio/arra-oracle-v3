import { route } from '../route.ts';
import { federationProvider, type FederationOptions } from './model.ts';

export default route('GET /api/federation/mesh/nodes', (app, path, options: FederationOptions = {}) => {
  const provider = federationProvider(options);
  return app.get(path, () => {
    const nodes = provider.listNodes();
    return { count: nodes.length, nodes };
  }, {
    detail: { tags: ['federation'], summary: 'List registered mesh nodes' },
  });
});
