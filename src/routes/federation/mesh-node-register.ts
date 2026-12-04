import type { MeshNodeInput } from '../../federation/capability-provider.ts';
import { route } from '../route.ts';
import { failure, federationProvider, MeshNodeBody, type FederationOptions } from './model.ts';

export default route('POST /api/federation/mesh/nodes/register', (app, path, options: FederationOptions = {}) => {
  const provider = federationProvider(options);
  return app.post(path, ({ body, set }) => {
    try {
      return {
        success: true,
        node: provider.registerNode(body as MeshNodeInput),
      };
    } catch (error) {
      return failure(error, set);
    }
  }, {
    body: MeshNodeBody,
    detail: { tags: ['federation'], summary: 'Register or update one federation mesh node' },
  });
});
