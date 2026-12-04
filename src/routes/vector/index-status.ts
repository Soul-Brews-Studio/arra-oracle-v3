/** GET /api/vector/index/status: the current indexing job. */
import { route } from '../route.ts';
import { proxyVectorIndexer } from './indexer-proxy.ts';
import { jobStatus } from './indexer-job.ts';

export default route('GET /api/vector/index/status', (app, path) => app.get(path, async ({ set }) => {
  const remote = await proxyVectorIndexer('status', set);
  if (remote) return remote;
  return jobStatus();
}, { detail: { tags: ['vector-indexer'], summary: 'Current indexing job status' } }));
