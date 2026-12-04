/** GET /api/arra/history/:sha/note: one note as it was at one commit (#3110). Owner only, read-only. */
import { t } from 'elysia';
import { noteAt } from '../../arra/history.ts';
import { route } from '../route.ts';
import { failed } from './guard.ts';

export default route('GET /api/arra/history/:sha/note', (app, path) => app.get(path, ({ params, query, set }) => {
  try { return { ok: true, sha: params.sha, path: query.path, markdown: noteAt(params.sha, query.path) }; }
  catch (error) { return failed(set, error, 404); }
}, { query: t.Object({ path: t.String({ minLength: 1 }) }), detail: { tags: ['arra'], summary: 'One note as it was at one commit' } }));
