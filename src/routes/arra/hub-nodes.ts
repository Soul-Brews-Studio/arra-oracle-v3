/** GET /api/arra/hub/nodes: hub work for the box owner (#3110 step 4); the logic is hubAction in hub-actions.ts. */
import { route } from '../route.ts';
import { run } from './hub-actions.ts';

export default route('GET /api/arra/hub/nodes', (app, path) => app.get(path, run('nodes'), { detail: { tags: ['arra'], summary: 'Hub: joined nodes (expiry, last seen, calls) and invites' } }));
