/** GET /api/arra/hubs: hub work for the box owner (#3110 step 4); the logic is hubAction in hub-actions.ts. */
import { route } from '../route.ts';
import { run } from './hub-actions.ts';

export default route('GET /api/arra/hubs', (app, path) => app.get(path, run('hubs'), { detail: { tags: ['arra'], summary: 'Node: hubs joined (no tokens shown)' } }));
