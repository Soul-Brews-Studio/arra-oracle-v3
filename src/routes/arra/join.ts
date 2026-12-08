/** POST /api/arra/join: hub work for the box owner (#3110 step 4); the logic is hubAction in hub-actions.ts. */
import { t } from 'elysia';
import { route } from '../route.ts';
import { run } from './hub-actions.ts';

export default route('POST /api/arra/join', (app, path) => app.post(path, run('join'), { body: t.Object({ url: t.String(), code: t.String(), label: t.Optional(t.String()) }), detail: { tags: ['arra'], summary: 'Node: join a hub with an invite code' } }));
