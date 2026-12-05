/** PUT /api/federation/snapshots/:file: upload one snapshot from a joined node (node token). */
import fs from 'fs';
import path from 'path';
import { snapshotDir } from '../../arra/snapshot.ts';
import { failed } from '../arra/guard.ts';
import { route } from '../route.ts';
import { nodeOr401, SNAPSHOT_FILE } from './model.ts';

export default route('PUT /api/federation/snapshots/:file', (app, routePath) => app.put(routePath, async ({ params, request, set }) => {
  const auth = nodeOr401(request, set);
  if ('error' in auth) return auth.error;
  if (!SNAPSHOT_FILE.test(params.file)) return failed(set, 'snapshot name must be lancedb-<model>-<sha>.tar.zst');
  fs.mkdirSync(snapshotDir(), { recursive: true });
  const bytes = new Uint8Array(await request.arrayBuffer());
  fs.writeFileSync(path.join(snapshotDir(), params.file), bytes);
  return { ok: true, file: params.file, bytes: bytes.length, from: auth.node.id };
}, { parse: 'none', detail: { tags: ['federation'], summary: 'Upload one snapshot from a joined node' } }));
