/** POST /api/vector/index/stop: ask the current indexing job to stop. */
import { route } from '../route.ts';
import { proxyVectorIndexer } from './indexer-proxy.ts';
import { indexer } from './indexer-job.ts';

export default route('POST /api/vector/index/stop', (app, path) => app.post(path, async ({ set }) => {
  const remote = await proxyVectorIndexer('stop', set, { method: 'POST' });
  if (remote) return remote;
  if (indexer.job.status !== 'indexing') return { status: indexer.job.status, stopped: false, job: indexer.job };
  indexer.stopRequestedJobId = indexer.job.jobId;
  indexer.job.status = 'stopping';
  indexer.job.error = 'Stop requested by operator';
  return { status: 'stopping', stopped: true, job: indexer.job };
}, { detail: { tags: ['vector-indexer'], summary: 'Request current vector indexing job stop' } }));
