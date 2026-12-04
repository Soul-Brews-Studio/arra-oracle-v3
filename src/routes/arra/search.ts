/** GET /api/arra/search: search grouped by source (self, hub:<name>) — #3110 step 3. */
import { t } from 'elysia';
import { route } from '../route.ts';
import { failed } from './guard.ts';
import { searchAction } from './search-actions.ts';

export default route('GET /api/arra/search', (app, path) => app.get(path, async ({ query, set }) => {
  try { return await searchAction(query.q, query.limit ? Number(query.limit) : undefined); } catch (error) { return failed(set, error); }
}, {
  query: t.Object({ q: t.String({ minLength: 1 }), limit: t.Optional(t.String()) }),
  detail: { tags: ['arra'], summary: 'Search grouped by source (self, hub:<name>); prefixes self: / shared: narrow' },
}));
