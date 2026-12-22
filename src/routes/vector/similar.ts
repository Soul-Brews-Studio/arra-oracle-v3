/**
 * GET /api/similar — vector nearest-neighbor lookup for a given doc id.
 */

import { handleSimilar } from '@/server/vector-handlers.ts';
import { createVectorProxy } from '@/server/vector-proxy.ts';
import { resolveVectorUrl } from '@/config.ts';
import { similarAllowed, tenantFilterSimilar } from './proxy-tenant.ts';
import { SimilarQuery } from './model.ts';
import { route } from '../route.ts';
import { sharedVectorRefusal } from '@/vector/shared-vector-guard.ts';

const currentProxy = () => createVectorProxy(resolveVectorUrl());

export default route('GET /api/similar', (app, path) => app.get(path,
  async ({ query, set }) => {
    const id = query.id;
    if (!id) {
      set.status = 400;
      return { error: 'Missing query parameter: id' };
    }
    const limit = Math.min(50, Math.max(1, parseInt(query.limit ?? '5')));
    const model = query.model;

    const refusal = sharedVectorRefusal('similar'); // a private space has no vectors in the shared store (#3436)
    if (refusal) { set.status = 400; return { error: refusal.message, results: [], docId: id }; }

    // VECTOR_URL set → proxy. On failure, fall through to 503.
    const proxy = currentProxy();
    if (proxy) {
      if (!similarAllowed(id)) return { results: [], docId: id };
      const remote = await proxy.similar(id, limit, model);
      if (remote) return tenantFilterSimilar(remote);
      set.status = 503;
      return { error: 'Vector proxy unavailable', results: [], docId: id };
    }

    try {
      return await handleSimilar(id, limit, model);
    } catch (e: any) {
      set.status = 404;
      return { error: e.message, results: [], docId: id };
    }
  },
  {
    query: SimilarQuery,
    detail: {
      tags: ['vector'],
      menu: { group: 'hidden' },
      summary: 'Vector nearest-neighbor lookup by doc id',
    },
  },
));
