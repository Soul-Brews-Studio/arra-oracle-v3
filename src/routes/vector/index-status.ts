/** GET /api/vector/index/status: the current indexing job. The store admin sees all of it; a space sees the state and counts of its own job (#3388). */
import { DEFAULT_TENANT_ID, activeTenantId } from '@/middleware/tenant.ts';
import { storeAdminDenied } from '@/server/store-admin.ts';
import { route } from '../route.ts';
import { proxyVectorIndexer } from './indexer-proxy.ts';
import { indexer, jobStatus, spaceJobView } from './indexer-job.ts';

export default route('GET /api/vector/index/status', (app, path) => app.get(path, async ({ set, request }) => {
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
