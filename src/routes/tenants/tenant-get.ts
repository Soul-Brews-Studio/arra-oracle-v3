import { t } from 'elysia';
import { isPrivateSpace } from '@/middleware/private-spaces.ts';
import { route } from '../route.ts';
import { normalizeTenantId, shownSpaceRow, spaceRows } from './model.ts';

// One space per id in any case (#3388): the lowercased row where there is one, and never `active` while a stored spelling is disabled.
export default route('GET /api/tenants/:id', (app, path) => app.get(path, ({ params, set }) => {
  const id = normalizeTenantId(params.id);
  if (!id) {
    set.status = 400;
    return { error: 'Invalid tenant id' };
  }
  const tenant = shownSpaceRow(spaceRows(id));
  if (!tenant || isPrivateSpace(id)) {
    set.status = 404;
    return { error: `Tenant not found: ${id}` };
  }
  return { tenant };
}, { params: t.Object({ id: t.String({ minLength: 1 }) }) }));
