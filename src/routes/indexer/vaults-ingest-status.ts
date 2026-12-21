import { getIngestJob } from '@/indexer/vault-ingest.ts';
import { route } from '../route.ts';

export default route('GET /api/indexer/vaults/ingest/:id', (app, path) => app.get(path, ({ params, set }) => {
  const job = getIngestJob(params.id);
  if (!job) { set.status = 404; return { ok: false, error: 'No such ingest job' }; }
  return { ok: true, job };
}, {
  detail: { tags: ['indexer'], menu: { group: 'hidden' }, summary: 'Progress of a vault ingest job' },
}));
