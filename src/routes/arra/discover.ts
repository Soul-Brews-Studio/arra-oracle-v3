/** GET /api/arra/discover: hub work for the box owner (#3110 step 4); the logic is hubAction in hub-actions.ts. */
import { t } from 'elysia';
import { route } from '../route.ts';
import { run } from './hub-actions.ts';

export default route('GET /api/arra/discover', (app, path) => app.get(path, run('discover'), { query: t.Object({ port: t.Optional(t.String()), hosts: t.Optional(t.String()) }), detail: { tags: ['arra'], summary: 'Find hubs on the tailnet' } }));
