import { handleContext } from '../../server/context.ts';
import { contextQuery } from './model.ts';
import { projectAllowedForTenant } from './tenant.ts';
import { route } from '../route.ts';

export default route('GET /api/context', (app, path) => app.get(path,
  ({ query, set }) => {
    const result = handleContext(query.cwd);
    if ('ghqPath' in result && !projectAllowedForTenant(result.ghqPath)) {
      set.status = 404;
      return { error: 'Project not found' };
    }
    return result;
  },
  {
    query: contextQuery,
    detail: {
      tags: ['files'],
      menu: { group: 'tools', path: '/evolution', order: 40 },
      summary: 'Context for a working directory',
    },
  },
));
