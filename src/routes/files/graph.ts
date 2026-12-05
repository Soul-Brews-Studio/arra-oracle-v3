import { handleGraph } from '../../server/handlers.ts';
import { graphQuery } from './model.ts';
import { handleTenantGraph } from './tenant.ts';
import { route } from '../route.ts';

export default route('GET /api/graph', (app, path) => app.get(path,
  ({ query }) => {
    const limit = query.limit ? parseInt(query.limit, 10) : undefined;
    return handleTenantGraph(limit) ?? handleGraph(limit);
  },
  {
    query: graphQuery,
    detail: {
      tags: ['files'],
      menu: { group: 'tools', order: 10 },
      summary: 'Graph visualization data',
    },
  },
));
