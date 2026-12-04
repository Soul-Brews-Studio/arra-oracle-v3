/** GET /api/arra/read: one document by id, the local copy or else the hub it came from — #3110 step 3. */
import { t } from 'elysia';
import { route } from '../route.ts';
import { failed } from './guard.ts';
import { readDoc } from './search-actions.ts';

export default route('GET /api/arra/read', (app, path) => app.get(path, async ({ query, set }) => {
  try { return await readDoc(query.id); } catch (error) { return failed(set, error, 404); }
}, {
  query: t.Object({ id: t.String({ minLength: 1 }) }),
  detail: { tags: ['arra'], summary: 'Open one document by id (local copy, else the hub it came from)' },
}));
