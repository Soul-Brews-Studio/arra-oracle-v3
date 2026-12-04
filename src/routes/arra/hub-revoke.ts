/** POST /api/arra/hub/revoke: hub work for the box owner (#3110 step 4); the logic is hubAction in hub-actions.ts. */
import { t } from 'elysia';
import { route } from '../route.ts';
import { run } from './hub-actions.ts';

export default route('POST /api/arra/hub/revoke', (app, path) => app.post(path, run('revoke'), { body: t.Object({ id: t.String(), why: t.Optional(t.String()), successor: t.Optional(t.String()) }), detail: { tags: ['arra'], summary: 'Hub: stop a node token now + RETIRED.md row' } }));
