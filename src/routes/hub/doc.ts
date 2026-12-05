/** GET /api/federation/doc/:id: one shared document, never a private row (node token). */
import { sqlite } from '../../db/index.ts';
import { readLocal } from '../../arra/search.ts';
import { failed } from '../arra/guard.ts';
import { route } from '../route.ts';
import { nodeOr401 } from './model.ts';

export default route('GET /api/federation/doc/:id', (app, path) => app.get(path, ({ params, request, set }) => {
  const auth = nodeOr401(request, set);
  if ('error' in auth) return auth.error;
  const doc = readLocal(sqlite, decodeURIComponent(params.id));
  if (!doc || doc.source === 'self') return failed(set, `no shared document ${params.id}`, 404);
  return { ok: true, ...doc };
}, { detail: { tags: ['federation'], summary: 'One shared document (never a private row)' } }));
