import { handleContext } from '@/server/context.ts';
import { storeAdminDenied } from '@/server/store-admin.ts';
import { contextQuery } from './model.ts';
import { projectAllowedForTenant } from './tenant.ts';
import { route } from '../route.ts';

export default route('GET /api/context', (app, path) => app.get(path,
  ({ query, request, set }) => {
    // git runs in the folder, with that folder's own settings: only the owner of the server names one. For anybody else it is the server's own.
    const result = handleContext(query.cwd && storeAdminDenied(request, process.env, 'POST') === null ? query.cwd : undefined);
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
      summary: 'Project of the server\'s own folder, or of `cwd` for the owner of the server',
    },
  },
));
