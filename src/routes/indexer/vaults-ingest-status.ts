import { getIngestJob } from '@/indexer/vault-ingest.ts';
import { activeTenantId, parseTenantTokens, validateTenantToken } from '@/middleware/tenant.ts';
import { canonicalSpaceId, sameSpace } from '@/middleware/space-id.ts';
import { storeAdminDenied } from '@/server/store-admin.ts';
import { route } from '../route.ts';

/** The caller shows the token a space is configured with: the same proof POST /ingest took for a space named in its body. */
function showsTokenFor(headers: Headers, space: string): boolean {
  const tokens = parseTenantTokens();
  if (!(tokens[space] ?? tokens['*'])) return false;
  try { validateTenantToken(headers, space, tokens); return true; } catch { return false; }
}

// A job is the space's own (#3388): another space's job id answers 404, as if it did not exist. The store admin sees every
// job, and so does a caller holding the job space's token (a job started with a space in the body, polled from another header).
export default route('GET /api/indexer/vaults/ingest/:id', (app, path) => app.get(path, ({ params, set, request }) => {
  const job = getIngestJob(params.id);
  const seen = job && (storeAdminDenied(request) === null || sameSpace(job.space, activeTenantId()) || showsTokenFor(request.headers, canonicalSpaceId(job.space)));
  if (!job || !seen) { set.status = 404; return { ok: false, error: 'No such ingest job' }; }
  return { ok: true, job };
}, {
  detail: { tags: ['indexer'], menu: { group: 'hidden' }, summary: 'Progress of a vault ingest job' },
}));
