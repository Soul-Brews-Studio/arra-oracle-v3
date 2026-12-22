/** GET /api/vector/index/status: the current indexing job. The store admin sees all of it; a space sees the state and counts of its own job (#3388). */
import { DEFAULT_TENANT_ID, activeTenantId } from '@/middleware/tenant.ts';
import { storeAdminDenied } from '@/server/store-admin.ts';
import { route } from '../route.ts';
import { indexer, jobStatus, spaceJobView } from './indexer-job.ts';

/** `wholeIndexJob`: the vector sidecar's own copy of the route (src/vector-server.ts). The sidecar has no login and no spaces. */
export interface IndexStatusOptions { wholeIndexJob?: boolean }

export default route('GET /api/vector/index/status', (app, path, options: IndexStatusOptions = {}) => app.get(path, async ({ request }) => {
  if (options.wholeIndexJob) return jobStatus();
  const admin = storeAdminDenied(request) === null;
  const viewer = activeTenantId();
  return admin ? jobStatus() : spaceJobView(indexer.job, indexer.job.space ?? DEFAULT_TENANT_ID, viewer);
}, { detail: { tags: ['vector-indexer'], summary: 'Current indexing job status' } }));
