/** GET /api/federation/snapshots/:file: download one snapshot (node token). */
import fs from 'fs';
import path from 'path';
import { snapshotDir } from '../../arra/snapshot.ts';
import { failed } from '../arra/guard.ts';
import { route } from '../route.ts';
import { nodeOr401, SNAPSHOT_FILE } from './model.ts';

export default route('GET /api/federation/snapshots/:file', (app, routePath) => app.get(routePath, ({ params, request, set }) => {
  const auth = nodeOr401(request, set);
  if ('error' in auth) return auth.error;
  const file = path.join(snapshotDir(), params.file);
  if (!SNAPSHOT_FILE.test(params.file) || !fs.existsSync(file)) return failed(set, `no snapshot ${params.file}`, 404);
  return new Response(Bun.file(file), { headers: { 'content-type': 'application/zstd' } });
}, { detail: { tags: ['federation'], summary: 'Download one snapshot' } }));
