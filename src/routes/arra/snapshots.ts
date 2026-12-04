/** GET /api/arra/snapshots: the local vector snapshots (#3110). */
import { route } from '../route.ts';
import { snapshotAction } from './vault-actions.ts';

export default route('GET /api/arra/snapshots', (app, path) => app.get(path, () => snapshotAction('list', {}), { detail: { tags: ['arra'], summary: 'List local vector snapshots' } }));
