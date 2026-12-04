/** GET /api/federation/snapshots: the snapshots this hub holds (node token). */
import fs from 'fs';
import { snapshotDir } from '../../arra/snapshot.ts';
import { route } from '../route.ts';
import { nodeOr401, SNAPSHOT_FILE } from './model.ts';

export default route('GET /api/federation/snapshots', (app, path) => app.get(path, ({ request, set }) => {
  const auth = nodeOr401(request, set);
  if ('error' in auth) return auth.error;
  const dir = snapshotDir();
  return { ok: true, snapshots: fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => SNAPSHOT_FILE.test(f)).sort() : [] };
}, { detail: { tags: ['federation'], summary: 'Snapshots this hub holds' } }));
