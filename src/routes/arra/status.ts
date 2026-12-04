/** GET /api/arra/status: this arra (data dir, docs per source, vaults, hubs, embedder, snapshots). */
import { sqlite } from '../../db/index.ts';
import { buildStatus } from '../../arra/status.ts';
import { route } from '../route.ts';

export default route('GET /api/arra/status', (app, path) => app.get(path, () => buildStatus(sqlite), {
  detail: { tags: ['arra'], summary: 'This arra: data dir, docs per source, vaults, hubs, embedder, snapshots' },
}));
