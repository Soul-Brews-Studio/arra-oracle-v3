/** POST /api/arra/hubs/leave: hub work for the box owner (#3110 step 4); the logic is hubAction in hub-actions.ts. */
import { t } from 'elysia';
import { route } from '../route.ts';
import { run } from './hub-actions.ts';

export default route('POST /api/arra/hubs/leave', (app, path) => app.post(path, run('leave'), { body: t.Object({ name: t.String() }), detail: { tags: ['arra'], summary: 'Node: drop a hub token locally' } }));
