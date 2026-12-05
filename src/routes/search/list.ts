/**
 * GET /api/list — paginated document listing with optional type/asOf filters.
 */

import { sqlite } from '../../db/index.ts';
import { filterResultsAsOf, parseAsOf } from '../../search/bitemporal.ts';
import { handleList } from '../../server/handlers.ts';
import { asOfResponse } from './asof.ts';
import { ListQuery } from './model.ts';
import { parseOffset, parsePositiveInt } from './query.ts';
import { handleTenantList } from './tenant-search.ts';
import { filterBySpace, parseSpace, type Space } from '../../arra/space.ts';
import { route } from '../route.ts';

export default route('GET /api/list', (app, path) => app.get(path,
  ({ query, set }) => {
    const asOf = parseAsOf(query.asOf);
    if (!asOf.ok) {
      set.status = 400;
      return { error: asOf.error };
    }
    const type = query.type ?? 'all';
    const limit = parsePositiveInt(query.limit, 10, 1000);
    const offset = parseOffset(query.offset);
    const group = query.group !== 'false';
    let space: Space | null;
    try { space = parseSpace(query.space); }
    catch (error) { set.status = 400; return { error: (error as Error).message }; }
    const fetchLimit = space ? Math.min(limit * 4 + offset, 1000) : limit;
    const fetchOffset = space ? 0 : offset;
    const tenantResult = handleTenantList(type, fetchLimit, fetchOffset, group, asOf.value);
    const result = tenantResult ?? handleList(type, fetchLimit, fetchOffset, group);
    if (space) {
      const inSpace = filterBySpace(sqlite, result.results as unknown as Array<{ id?: string }>, space);
      result.results = inSpace.slice(offset, offset + limit) as unknown as typeof result.results;
      result.total = inSpace.length;
    }
    if (asOf.value && !tenantResult) {
      result.results = filterResultsAsOf(
        sqlite,
        result.results as unknown as Array<Record<string, unknown>>,
        asOf.value,
      ) as unknown as typeof result.results;
      result.total = result.results.length;
    }
    return { ...result, ...asOfResponse(asOf.value) };
  },
  {
    query: ListQuery,
    detail: {
      tags: ['search'],
      menu: { group: 'main', path: '/feed', order: 20 },
      summary: 'List oracle documents with optional asOf valid-time filtering',
    },
  },
));
