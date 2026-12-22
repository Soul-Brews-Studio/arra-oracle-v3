/** GET /api/vector/index/status: the current indexing job. The store admin sees all of it; a space sees the state and counts of its own job (#3388). */
import { DEFAULT_TENANT_ID, activeTenantId } from '@/middleware/tenant.ts';
import { storeAdminDenied } from '@/server/store-admin.ts';
import { route } from '../route.ts';
import { proxyVectorIndexer } from './indexer-proxy.ts';
import { indexer, jobStatus, spaceJobView } from './indexer-job.ts';

/** `wholeIndexJob`: the vector sidecar's own copy of the route (src/vector-server.ts). The sidecar has no login and no spaces,
 *  and the main server asks it with no credential, so it answers with the whole job and the main server makes the per-space view. */
export interface IndexStatusOptions { wholeIndexJob?: boolean }

export default route('GET /api/vector/index/status', (app, path, options: IndexStatusOptions = {}) => app.get(path, async ({ set, request }) => {
  if (options.wholeIndexJob) return jobStatus();
  const admin = storeAdminDenied(request) === null;
  const viewer = activeTenantId();
  const remote = await proxyVectorIndexer('status', set);
  if (remote) {
    if (admin) return remote;
    // The sidecar's job is this space's only when this server started it for this space; an error body or an unknown job reads as idle.
    const jobId = (remote as { jobId?: unknown }).jobId;
    const own = indexer.remote !== null && typeof jobId === 'string' && jobId === indexer.remote.jobId;
    set.status = 200;
    return spaceJobView(remote, own ? indexer.remote!.space : null, viewer);
  }
  return admin ? jobStatus() : spaceJobView(indexer.job, indexer.job.space ?? DEFAULT_TENANT_ID, viewer);
}, { detail: { tags: ['vector-indexer'], summary: 'Current indexing job status' } }));
