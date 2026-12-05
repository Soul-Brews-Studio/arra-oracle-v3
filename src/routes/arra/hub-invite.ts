/** POST /api/arra/hub/invite: hub work for the box owner (#3110 step 4); the logic is hubAction in hub-actions.ts. */
import { t } from 'elysia';
import { route } from '../route.ts';
import { run } from './hub-actions.ts';

export default route('POST /api/arra/hub/invite', (app, path) => app.post(path, run('invite'), { body: t.Optional(t.Object({ for: t.Optional(t.String()), label: t.Optional(t.String()) })), detail: { tags: ['arra'], summary: 'Hub: one-use invite code (10 min); the node lasts --for' } }));
