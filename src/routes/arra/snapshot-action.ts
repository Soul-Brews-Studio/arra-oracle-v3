/** POST /api/arra/snapshot/:action: manual vector snapshot create, push <dest>, pull <src> (#3110). */
import { t } from 'elysia';
import { route } from '../route.ts';
import { failed } from './guard.ts';
import { SnapshotBody, snapshotAction } from './vault-actions.ts';

export default route('POST /api/arra/snapshot/:action', (app, path) => app.post(path, async ({ params, body, set }) => {
  try {
    const result = await snapshotAction(params.action, body ?? {});
    if (!result.ok) set.status = 409;
    return result;
  } catch (error) { return failed(set, error); }
}, { body: t.Optional(SnapshotBody), detail: { tags: ['arra'], summary: 'Manual vector snapshot: create, push <dest>, pull <src>' } }));
