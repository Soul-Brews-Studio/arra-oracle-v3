/** GET /api/vector/index/status: the current indexing job. The store admin sees all of it; a space sees the state and counts of its own job (#3388). */
import { DEFAULT_TENANT_ID, activeTenantId } from '@/middleware/tenant.ts';
import { storeAdminDenied } from '@/server/store-admin.ts';
import { route } from '../route.ts';
import { indexer, jobStatus, spaceJobView } from './indexer-job.ts';

export default route('GET /api/vector/index/status', (app, path) => app.get(path, async ({ request }) => {
  const admin = storeAdminDenied(request) === null;
  const viewer = activeTenantId();
  return admin ? jobStatus() : spaceJobView(indexer.job, indexer.job.space ?? DEFAULT_TENANT_ID, viewer);
}, { detail: { tags: ['vector-indexer'], summary: 'Current indexing job status' } }));
