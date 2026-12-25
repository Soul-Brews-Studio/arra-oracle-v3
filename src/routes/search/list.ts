/**
 * GET /api/list — paginated document listing with optional type/asOf filters.
 */

import { parseAsOf } from '@/search/bitemporal.ts';
import { asOfResponse } from './asof.ts';
import { ListQuery } from './model.ts';
import { parseOffset, parsePositiveInt } from './query.ts';
import { handleTenantList } from './tenant-search.ts';
import { parseSpace, type Space } from '@/arra/space.ts';
import { handleSpaceList } from './space-list.ts';
import { allSpacesActive } from '@/middleware/tenant.ts';
import { allSpacesDenied } from '@/middleware/all-spaces.ts';
import { handleAllSpacesList } from './all-spaces.ts';
import { resolveListTypes } from './list-types.ts';
import { route } from '../route.ts';

export default route('GET /api/list', (app, path) => app.get(path,
  ({ query, set, request }) => {
    // All spaces: the caller is authenticated by now (api-key-auth, api-token); may they read every tenant? (#3299)
    const denied = allSpacesActive() ? allSpacesDenied(request.headers) : null;
    if (denied) { set.status = 403; return { success: false, error: denied }; }
    const asOf = parseAsOf(query.asOf);
    if (!asOf.ok) {
      set.status = 400;
      return { error: asOf.error };
    }
    const { type, exclude } = resolveListTypes(query.type ?? 'all', query.exclude_type);
    const limit = parsePositiveInt(query.limit, 10, 1000);
    const offset = parseOffset(query.offset);
    const group = query.group !== 'false';
    let space: Space | null;
    try { space = parseSpace(query.space); }
    catch (error) { set.status = 400; return { error: (error as Error).message }; }
    // X-Oracle-Tenant: * (Studio's Everything, #3299): every tenant, each row with its tenant (all-spaces.ts).
    if (allSpacesActive()) return { ...handleAllSpacesList(type, limit, offset, group, asOf.value, space, exclude), ...asOfResponse(asOf.value) };
    // A space is a WHERE clause (space-list.ts): paging and the total run over the space's own documents.
    if (space) return { ...handleSpaceList(space, type, limit, offset, group, asOf.value, exclude), ...asOfResponse(asOf.value) };
    // One tenant: the header's, else the default tenant (#3313). The unscoped handleList read every tenant's rows.
    return { ...handleTenantList(type, limit, offset, group, asOf.value, exclude)!, ...asOfResponse(asOf.value) };
  },
  {
    query: ListQuery,
    detail: {
      tags: ['search'],
      summary: 'List oracle documents with optional asOf valid-time filtering',
    },
  },
));
