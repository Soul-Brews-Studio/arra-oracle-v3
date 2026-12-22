import { getIngestJob } from '@/indexer/vault-ingest.ts';
import { activeTenantId } from '@/middleware/tenant.ts';
import { storeAdminDenied } from '@/server/store-admin.ts';
import { route } from '../route.ts';

// A job is the space's own (#3388): another space's job id answers 404, as if it did not exist. The store admin sees every job.
export default route('GET /api/indexer/vaults/ingest/:id', (app, path) => app.get(path, ({ params, set, request }) => {
  const job = getIngestJob(params.id, storeAdminDenied(request) === null ? null : activeTenantId());
  if (!job) { set.status = 404; return { ok: false, error: 'No such ingest job' }; }
  return { ok: true, job };
}, {
  detail: { tags: ['indexer'], menu: { group: 'hidden' }, summary: 'Progress of a vault ingest job' },
}));
